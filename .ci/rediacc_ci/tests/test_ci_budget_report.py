"""`rediacc_ci.ci.budget_report`'s T3.2/T3.3 additions (PLAN-ci-time-budget, operator spec W): the lane/unit duration schema `.ci/config/lane-durations.json` gets written into, the parsers for the five T1.6 unit-duration artifact formats, and the `--refresh`/`--check` commands built on top of them.

FIXTURE-DRIVEN, NO NETWORK. Every test here drives a pure function directly, or a network-touching one (`compute_lane_durations`, `collect_unit_durations`) through its injectable `compute`/`list_artifacts`/`download` parameters -- the same seam the module's own docstring names as the reason those parameters exist: T1.6 has not landed, so there is no live artifact to record a fixture FROM, only the contract this module's own docstring defines. `refresh_lane_durations`/`check_lane_durations` are driven the same way, through their own `compute` parameter, so neither test calls `gh` or the real Actions API.

T1.1's `build_report`/`collect_class` machinery is retested only for its sample selection (the per-class branch scope and the sampled-run record, P2's 2026-09-28 fix). `fetch_runs`/`fetch_jobs`/`fetch_artifacts` ARE part of T3.1's own fix set (pagination, explicit sort, staleness) and are retested below, against `br.ghx.api_json` monkeypatched -- still no real `gh` call.

T3.1 ALSO CLOSES `scripts/gates/check-lane-budget.ts`'s own BLOCKER, so several tests below drive the real parser against classnames and describe titles MEASURED live from a real downloaded artifact (cited by run id in each test's own docstring) and check the produced ids against the ACTUALLY COMMITTED shard manifest (`.ci/config/shards/*.json`, read via `rediacc_ci.paths.repo_root()`) rather than a copy of it -- the same "prove it against the real committed file" shape `check-lane-budget.ts`'s own selftest uses for `quality-code`'s manifest.
"""

from __future__ import annotations

import io
import json
import re
import threading
import time
import zipfile
from typing import TYPE_CHECKING, Any, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.ci import budget_report as br
from rediacc_ci.testrun import e2e as e2e_run
from rediacc_ci.well_known import GH_REPO

if TYPE_CHECKING:
    from collections.abc import Callable

# --------------------------------------------------------------------------- parse_workflow_jobs: has_matrix ---------------------------------------------------------------------------


def test_parse_workflow_jobs_captures_has_matrix():
    text = """jobs:
  quality-code:
    name: Code
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3, 4]
    steps:
      - run: echo hi
  quality-content:
    name: Content
    runs-on: ubuntu-latest
    steps:
      - run: echo hi
"""
    jobs = br.parse_workflow_jobs(text)
    assert jobs["quality-code"]["has_matrix"] is True
    assert jobs["quality-content"]["has_matrix"] is False


# --------------------------------------------------------------------------- _display_name_pattern ---------------------------------------------------------------------------


def test_display_name_pattern_template_segments_become_wildcards():
    pattern = br._display_name_pattern(
        "Tests + Infra / E2E Workers (${{ matrix.os-image }}, ${{ matrix.shard }}/8)", False
    )
    assert pattern.match("Tests + Infra / E2E Workers (ubuntu-24.04, 3/8)")
    assert not pattern.match("Tests + Infra / E2E Workers")


def test_display_name_pattern_matrix_without_template_gets_optional_suffix():
    pattern = br._display_name_pattern("Quality / Code", True)
    assert pattern.match("Quality / Code")
    assert pattern.match("Quality / Code (1)")
    assert not pattern.match("Quality / Content")


def test_display_name_pattern_plain_name_matches_verbatim_only():
    pattern = br._display_name_pattern("Quality / Content", False)
    assert pattern.match("Quality / Content")
    # CONTROL: an unsharded lane's exact name must not accidentally accept a sharded-looking suffix -- that would let a same-prefixed sharded lane's legs satisfy an unsharded lane's own pattern.
    assert not pattern.match("Quality / Content (1)")


# --------------------------------------------------------------------------- lane_display_patterns ---------------------------------------------------------------------------

_FIXTURE_CI_YML = """jobs:
  quality:
    name: Quality
    uses: ./.github/workflows/ci-quality.yml
  tests:
    name: Tests + Infra
    uses: ./.github/workflows/ct-tests.yml
"""

_FIXTURE_QUALITY_YML = """jobs:
  quality-code:
    name: Code
    strategy:
      matrix:
        shard: [1, 2, 3, 4]
  quality-content:
    name: Content
"""

_FIXTURE_CT_TESTS_YML = """jobs:
  test-e2e-workers:
    name: E2E Workers (${{ matrix.os-image }}, ${{ matrix.shard }}/8)
"""


def _write_fixture_workflows(tmp_path):
    workflows = tmp_path / ".github" / "workflows"
    workflows.mkdir(parents=True)
    (workflows / "ci.yml").write_text(_FIXTURE_CI_YML, encoding="utf-8")
    (workflows / "ci-quality.yml").write_text(_FIXTURE_QUALITY_YML, encoding="utf-8")
    (workflows / "ct-tests.yml").write_text(_FIXTURE_CT_TESTS_YML, encoding="utf-8")
    return tmp_path


def test_lane_display_patterns_aliases_caller_and_callee_names(tmp_path):
    root = _write_fixture_workflows(tmp_path)
    patterns = br.lane_display_patterns(root, "ci.yml")
    assert patterns["quality-code"].match("Quality / Code (1)")
    assert patterns["quality-content"].match("Quality / Content")
    assert not patterns["quality-content"].match("Quality / Content (1)")
    assert patterns["test-e2e-workers"].match("Tests + Infra / E2E Workers (ubuntu-24.04, 3/8)")


def test_lane_display_patterns_names_a_top_level_step_lane_only_when_asked(tmp_path):
    """`plan-groups` is a job of ci.yml itself, not a callee's: without it named, it has no entry (the red the live lane-budget control hit); named, it gets its plain display name, and no other top-level job becomes a lane."""
    root = _write_fixture_workflows(tmp_path)
    ci = root / ".github" / "workflows" / "ci.yml"
    ci.write_text(
        ci.read_text(encoding="utf-8") + "  plan-groups:\n    name: Plan Groups\n", encoding="utf-8"
    )
    assert "plan-groups" not in br.lane_display_patterns(root, "ci.yml")
    patterns = br.lane_display_patterns(root, "ci.yml", ["plan-groups", "quality", "nope"])
    assert patterns["plan-groups"].match("Plan Groups")
    assert not patterns["plan-groups"].match("Plan Groups (1)")
    # a caller job is no lane; an unknown id is no key
    assert "quality" not in patterns
    assert "nope" not in patterns


def test_lane_display_patterns_has_no_entry_for_a_lane_not_split_out_yet(tmp_path):
    """A lane absent from the workflow entirely (T2.12/T2.14/T2.16 not yet landed for it) is simply not a key here -- never a crash, never a guessed pattern."""
    root = _write_fixture_workflows(tmp_path)
    patterns = br.lane_display_patterns(root, "ci.yml")
    assert "ops-tutorials" not in patterns


# --------------------------------------------------------------------------- job_fixed_cost_minutes ---------------------------------------------------------------------------


def test_job_fixed_cost_minutes_measures_up_to_the_runner_step():
    job = {
        "started_at": "2026-09-27T00:00:00Z",
        "steps": [
            {"name": "Checkout", "started_at": "2026-09-27T00:00:05Z"},
            {"name": "Setup workspace", "started_at": "2026-09-27T00:01:00Z"},
            {"name": "Run E2E Tests (Workers)", "started_at": "2026-09-27T00:05:00Z"},
            {"name": "Upload logs", "started_at": "2026-09-27T00:40:00Z"},
        ],
    }
    minutes = br.job_fixed_cost_minutes(job, br.RUNNER_STEP_PATTERNS["test-e2e-workers"])
    assert minutes == pytest.approx(5.0)


def test_job_fixed_cost_minutes_is_none_when_no_step_matches():
    """Never a guessed 0, never the whole job -- an absent runner step means an absent estimate."""
    job = {
        "started_at": "2026-09-27T00:00:00Z",
        "steps": [{"name": "Checkout", "started_at": "2026-09-27T00:00:05Z"}],
    }
    assert br.job_fixed_cost_minutes(job, br.RUNNER_STEP_PATTERNS["test-e2e-workers"]) is None


# --------------------------------------------------------------------------- the five T1.6 unit-duration parsers ---------------------------------------------------------------------------


def test_parse_playwright_unit_ms_sums_every_test_and_attempt_per_file():
    text = json.dumps(
        {
            "suites": [
                {
                    "specs": [
                        {
                            "file": "a.spec.ts",
                            "tests": [{"results": [{"duration": 1000}, {"duration": 500}]}],
                        }
                    ],
                    "suites": [
                        {
                            "specs": [
                                {"file": "b.spec.ts", "tests": [{"results": [{"duration": 2000}]}]}
                            ]
                        }
                    ],
                }
            ]
        }
    )
    out = br.parse_playwright_unit_ms(text, "test-e2e-workers")
    assert out == {"e2e-workers:a.spec.ts": 1500.0, "e2e-workers:b.spec.ts": 2000.0}


def test_parse_playwright_unit_ms_prefixes_by_lane():
    text = json.dumps(
        {"suites": [{"specs": [{"file": "x.spec.ts", "tests": [{"results": [{"duration": 1}]}]}]}]}
    )
    out = br.parse_playwright_unit_ms(text, "test-account-e2e")
    assert list(out.keys()) == ["account-e2e:x.spec.ts"]


def test_parse_playwright_unit_ms_raises_on_malformed_json():
    with pytest.raises(ValueError, match="not JSON"):
        br.parse_playwright_unit_ms("not json", "test-e2e-workers")


def test_parse_pytest_junit_unit_ms_by_file_for_quality_pytest():
    text = (
        "<testsuites><testsuite>"
        '<testcase classname="tests.foo" name="test_x" file="tests/foo.py" time="1.5"/>'
        '<testcase classname="tests.foo" name="test_y" file="tests/foo.py" time="0.5"/>'
        "</testsuite></testsuites>"
    )
    out = br.parse_pytest_junit_unit_ms(text, "quality-pytest")
    assert out == {"pytest:tests/foo.py": pytest.approx(2000.0)}


def test_parse_pytest_junit_unit_ms_by_basename_for_renet_integration():
    text = '<testsuites><testsuite><testcase classname="x" file="tests/integration/test_a.py" time="3"/></testsuite></testsuites>'
    out = br.parse_pytest_junit_unit_ms(text, "test-renet-integration")
    assert out == {"renet-integration:test_a.py": pytest.approx(3000.0)}


def test_parse_pytest_junit_unit_ms_falls_back_to_classname_without_a_file_attribute():
    text = '<testsuites><testsuite><testcase classname="tests.foo" name="test_x" time="1"/></testsuite></testsuites>'
    out = br.parse_pytest_junit_unit_ms(text, "quality-pytest")
    assert out == {"pytest:tests/foo.py": pytest.approx(1000.0)}


def test_parse_pytest_junit_unit_ms_raises_on_malformed_xml():
    with pytest.raises(ValueError, match="not XML"):
        br.parse_pytest_junit_unit_ms("<not-xml", "quality-pytest")


def test_parse_gotestsum_junit_unit_ms_keys_by_bare_package_path():
    text = (
        "<testsuites><testsuite>"
        '<testcase classname="github.com/rediacc/renet/pkg/foo" name="TestA" time="1.0"/>'
        '<testcase classname="github.com/rediacc/renet/pkg/foo" name="TestB" time="1.25"/>'
        "</testsuite></testsuites>"
    )
    out = br.parse_gotestsum_junit_unit_ms(text)
    assert out == {"github.com/rediacc/renet/pkg/foo": pytest.approx(2250.0)}


def test_parse_gotestsum_junit_unit_ms_records_a_package_with_no_tests_at_its_suite_time():
    text = (
        "<testsuites>"
        '<testsuite tests="0" time="0.763" name="github.com/rediacc/renet/pkg/notests"></testsuite>'
        '<testsuite tests="1" time="9.0" name="github.com/rediacc/renet/pkg/foo">'
        '<testcase classname="github.com/rediacc/renet/pkg/foo" name="TestA" time="1.5"/>'
        "</testsuite></testsuites>"
    )
    out = br.parse_gotestsum_junit_unit_ms(text)
    # the no-test package gets its measured compile-and-run time; the tested one keeps the testcase sum, not the suite's 9.0 s
    assert out == {
        "github.com/rediacc/renet/pkg/notests": pytest.approx(763.0),
        "github.com/rediacc/renet/pkg/foo": pytest.approx(1500.0),
    }


def test_parse_tutorial_summary_unit_ms():
    text = json.dumps({"tutorials": [{"slug": "quickstart", "duration_ms": 90000}]})
    assert br.parse_tutorial_summary_unit_ms(text) == {"tutorial:quickstart": 90000.0}


# --------------------------------------------------------------------------- parse_unit_duration_artifact (the zip layer) ---------------------------------------------------------------------------


def _zip_with(member_name: str, content: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        archive.writestr(member_name, content)
    return buf.getvalue()


def _zip_with_many(members: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        for member_name, content in members.items():
            archive.writestr(member_name, content)
    return buf.getvalue()


def test_parse_unit_duration_artifact_dispatches_by_lane_format():
    blob = _zip_with(
        "results.json",
        json.dumps(
            {
                "suites": [
                    {"specs": [{"file": "a.spec.ts", "tests": [{"results": [{"duration": 2000}]}]}]}
                ]
            }
        ),
    )
    assert br.parse_unit_duration_artifact("test-e2e-workers", blob) == {
        "e2e-workers:a.spec.ts": 2000.0
    }


def test_parse_unit_duration_artifact_raises_when_no_member_matches_the_expected_suffix():
    blob = _zip_with("readme.txt", "nothing useful")
    with pytest.raises(ValueError, match="carries no"):
        br.parse_unit_duration_artifact("test-e2e-workers", blob)


def test_parse_unit_duration_artifact_raises_for_an_undeclared_lane():
    blob = _zip_with("results.json", "{}")
    with pytest.raises(ValueError, match="no unit-duration artifact format"):
        br.parse_unit_duration_artifact("not-a-real-lane", blob)


def _playwright_json(file_name: str, duration_ms: int) -> str:
    return json.dumps(
        {
            "suites": [
                {
                    "specs": [
                        {"file": file_name, "tests": [{"results": [{"duration": duration_ms}]}]}
                    ]
                }
            ]
        }
    )


def test_parse_unit_duration_artifact_sums_several_members_of_the_same_format():
    """CONTROL: a sharded E2E leg's own runner can invoke Playwright more than once, writing one `unit-durations*.json` per invocation into the SAME artifact. Two members naming the same spec file must sum to that file's total duration, not have one silently discarded by `next(...)`."""
    blob = _zip_with_many(
        {
            "unit-durations-1.json": _playwright_json("a.spec.ts", 2000),
            "unit-durations-2.json": _playwright_json("a.spec.ts", 500),
        }
    )
    assert br.parse_unit_duration_artifact("test-e2e-workers", blob) == {
        "e2e-workers:a.spec.ts": 2500.0
    }


def test_parse_unit_duration_artifact_single_member_is_unchanged():
    """INVERSE of the control above: with exactly one matching member, summing across "every matching member" degenerates to the original single-member behavior."""
    blob = _zip_with("unit-durations-1.json", _playwright_json("a.spec.ts", 2000))
    assert br.parse_unit_duration_artifact("test-e2e-workers", blob) == {
        "e2e-workers:a.spec.ts": 2000.0
    }


# --------------------------------------------------------------------------- collect_unit_durations: the missing-lane report ---------------------------------------------------------------------------


def test_collect_unit_durations_reports_a_lane_with_zero_artifacts_rather_than_skipping_it():
    """T3.2's own instruction: "Missing artifacts for a lane must be reported per lane, never silently skipped." A lane the fake never serves an artifact for must appear in `missing`, not simply be absent from the result with no trace."""
    blob = _zip_with(
        "results.json",
        json.dumps(
            {
                "suites": [
                    {"specs": [{"file": "a.spec.ts", "tests": [{"results": [{"duration": 500}]}]}]}
                ]
            }
        ),
    )

    def fake_list(_repo, _run_id):
        return [{"id": "art-1", "name": "unit-durations-test-e2e-workers-ubuntu-abc123"}]

    def fake_download(_repo, _artifact_id):
        return blob

    per_lane, missing = br.collect_unit_durations(
        GH_REPO,
        [1],
        ["test-e2e-workers", "test-account-e2e"],
        list_artifacts=fake_list,
        download=fake_download,
    )
    assert per_lane["test-e2e-workers"] == {"e2e-workers:a.spec.ts": [500.0]}
    assert per_lane["test-account-e2e"] == {}
    assert missing == ["test-account-e2e"]


@pytest.mark.parametrize(("fails", "expected"), [(True, []), (False, ["a", "b"])])
def test_collect_unit_durations_never_calls_an_unlisted_lane_missing(capsys, fails, expected):
    """2026-12-24: "error connecting to api.github.com" on one of four runs, and three lanes read as having no artifacts."""

    def fake_list(_repo, run_id):
        if fails and run_id == 2:
            raise br.ghx.GhError(["gh", "api"], 1, "error connecting", br.ghx.FAILURE_FAILED)
        return []

    _, missing = br.collect_unit_durations(GH_REPO, [1, 2], ["a", "b"], list_artifacts=fake_list)
    assert missing == expected
    assert ("is not judged: a, b" in "".join(capsys.readouterr())) is fails


def test_collect_unit_durations_passes_over_an_expired_artifact_without_downloading_it():
    """The repository keeps artifacts 3 days and the run sample spans 14 (SAMPLE_MAX_AGE_DAYS), so older runs list their zips as `expired`. Those are never downloaded; a live sibling still is, and a lane left with only expired artifacts is reported missing rather than read as measured."""
    blob = _zip_with(
        "results.json",
        json.dumps(
            {
                "suites": [
                    {"specs": [{"file": "a.spec.ts", "tests": [{"results": [{"duration": 500}]}]}]}
                ]
            }
        ),
    )
    listed: dict[int, list[dict[str, Any]]] = {
        1: [{"id": "live", "name": "unit-durations-test-e2e-workers-x-new"}],
        2: [
            {"id": "gone", "name": "unit-durations-test-e2e-workers-x-old", "expired": True},
            {"id": "gone2", "name": "unit-durations-test-account-e2e-x-old", "expired": True},
        ],
    }
    downloaded: list[str] = []

    def fake_download(_repo, artifact_id):
        downloaded.append(artifact_id)
        return blob

    per_lane, missing = br.collect_unit_durations(
        GH_REPO,
        [1, 2],
        ["test-e2e-workers", "test-account-e2e"],
        list_artifacts=lambda _repo, run_id: listed[run_id],
        download=fake_download,
    )
    assert downloaded == ["live"]
    assert per_lane["test-e2e-workers"] == {"e2e-workers:a.spec.ts": [500.0]}
    assert missing == ["test-account-e2e"]


def test_collect_unit_durations_no_lane_missing_when_every_lane_gets_an_artifact():
    def fake_list(_repo, _run_id):
        return [{"id": "1", "name": "unit-durations-test-e2e-workers-x-sha"}]

    def fake_download(_repo, _artifact_id):
        return _zip_with("results.json", '{"suites": []}')

    _, missing = br.collect_unit_durations(
        GH_REPO,
        [1],
        ["test-e2e-workers"],
        list_artifacts=fake_list,
        download=fake_download,
    )
    assert missing == []


def test_collect_unit_durations_survives_a_download_failure_and_still_reports_missing():
    def fake_list(_repo, _run_id):
        return [{"id": "1", "name": "unit-durations-test-e2e-workers-x-sha"}]

    def failing_download(_repo, _artifact_id):
        raise OSError("network hiccup")

    per_lane, missing = br.collect_unit_durations(
        GH_REPO,
        [1],
        ["test-e2e-workers"],
        list_artifacts=fake_list,
        download=failing_download,
    )
    assert per_lane["test-e2e-workers"] == {}
    assert missing == ["test-e2e-workers"]


def _duration_blob(ms: int) -> bytes:
    return _zip_with(
        "results.json",
        json.dumps(
            {
                "suites": [
                    {"specs": [{"file": "a.spec.ts", "tests": [{"results": [{"duration": ms}]}]}]}
                ]
            }
        ),
    )


def test_collect_unit_durations_downloads_artifacts_concurrently():
    """A 10-run sample is several hundred zips, and one-at-a-time with no output ran past 15 minutes. Four downloads that only return once all four are inside `download` at the same moment can finish only if the reads overlap; a serial loop leaves the first one alone at the barrier, which breaks it."""
    barrier = threading.Barrier(4, timeout=10)
    blob = _duration_blob(500)

    def fake_list(_repo, _run_id):
        return [
            {"id": str(i), "name": "unit-durations-test-e2e-workers-x%d-sha" % i} for i in range(4)
        ]

    def gated_download(_repo, _artifact_id):
        barrier.wait()
        return blob

    per_lane, missing = br.collect_unit_durations(
        GH_REPO,
        [1],
        ["test-e2e-workers"],
        list_artifacts=fake_list,
        download=gated_download,
    )
    assert per_lane["test-e2e-workers"] == {"e2e-workers:a.spec.ts": [500.0] * 4}
    assert missing == []


def test_collect_unit_durations_merges_in_run_then_artifact_order_whatever_finishes_first():
    """Completion order is the scheduler's; the result must be the walk the serial loop made (run, then lane, then artifact). Later artifacts finish first here, so a merge in completion order would come out reversed."""
    by_id = {"1": 100, "2": 200, "3": 300, "4": 400}

    def fake_list(_repo, run_id):
        ids = ("1", "2") if run_id == 1 else ("3", "4")
        return [{"id": i, "name": "unit-durations-test-e2e-workers-x%s-sha" % i} for i in ids]

    def reverse_finishing_download(_repo, artifact_id):
        time.sleep((5 - int(artifact_id)) * 0.02)
        return _duration_blob(by_id[artifact_id])

    per_lane, _missing = br.collect_unit_durations(
        GH_REPO,
        [1, 2],
        ["test-e2e-workers"],
        list_artifacts=fake_list,
        download=reverse_finishing_download,
    )
    assert per_lane["test-e2e-workers"] == {"e2e-workers:a.spec.ts": [100.0, 200.0, 300.0, 400.0]}


def test_collect_unit_durations_one_failed_download_does_not_lose_the_others():
    blob = _duration_blob(700)

    def fake_list(_repo, _run_id):
        return [
            {"id": "ok-1", "name": "unit-durations-test-e2e-workers-a-sha"},
            {"id": "bad", "name": "unit-durations-test-e2e-workers-b-sha"},
            {"id": "ok-2", "name": "unit-durations-test-e2e-workers-c-sha"},
        ]

    def flaky_download(_repo, artifact_id):
        if artifact_id == "bad":
            raise OSError("network hiccup")
        return blob

    per_lane, missing = br.collect_unit_durations(
        GH_REPO,
        [1],
        ["test-e2e-workers"],
        list_artifacts=fake_list,
        download=flaky_download,
    )
    assert per_lane["test-e2e-workers"] == {"e2e-workers:a.spec.ts": [700.0, 700.0]}
    assert missing == []


# --------------------------------------------------------------------------- T3.3: leg_over_budget_finding / drift_finding ---------------------------------------------------------------------------


def test_leg_over_budget_finding_fires_at_12_1_not_at_11_9():
    assert br.leg_over_budget_finding("lane-a", 12.1) is not None
    assert br.leg_over_budget_finding("lane-a", 11.9) is None
    assert br.leg_over_budget_finding("lane-a", 12.0) is None  # exactly at budget: not over


def test_drift_finding_fires_at_26_percent_not_at_24_percent():
    assert br.drift_finding("job", 10.0, 12.6) is not None
    assert br.drift_finding("job", 10.0, 12.4) is None


def test_drift_finding_is_none_when_either_side_is_unmeasured():
    assert br.drift_finding("job", None, 12.6) is None
    assert br.drift_finding("job", 10.0, None) is None


def test_drift_finding_zero_committed_zero_measured_is_not_drifted():
    assert br.drift_finding("job", 0.0, 0.0) is None


def test_drift_finding_zero_committed_nonzero_measured_is_drifted():
    assert br.drift_finding("job", 0.0, 5.0) is not None


# --------------------------------------------------------------------------- refresh_lane_durations ---------------------------------------------------------------------------


def _fake_compute(**overrides):
    base: dict[str, object] = {
        "jobs": {},
        "units": {},
        "job_max_seconds": {},
        "job_p90_minutes": {},
        "gate_step_p90_seconds": {},
        "missing_artifact_lanes": [],
    }
    base.update(overrides)
    # Every entry a fake measures carries enough runs for the strictest keep rule (`MIN_VARIANT_RUNS`, which `variantCosts` and `job_p90_minutes` use) unless the test says otherwise, so a test about merging or drift is not silently turned into a test about thin samples.
    if "measured_runs" not in overrides:
        base["measured_runs"] = {
            section: dict.fromkeys(
                cast("dict[str, Any]", base.get(section) or {}), br.MIN_VARIANT_RUNS
            )
            for section in ("jobs", "job_p90_minutes", "gate_step_p90_seconds", "variant_costs")
        }

    def compute(_repo, _workflow, _branch, _limit):
        return base

    return compute


def test_refresh_lane_durations_refuses_a_stale_sample_and_leaves_the_file_alone(tmp_path):
    path = tmp_path / "lane-durations.json"
    original = json.dumps({"refreshed_at": "2026-01-01T00:00:00Z", "concurrency": 20, "jobs": {}})
    path.write_text(original)
    compute = _fake_compute(
        jobs={"quality-code": 1.0},
        stale_sample=[
            "run 1 (created 2026-08-30T23:24:50Z) is 28.2 day(s) old, over the 14-day sample limit."
        ],
    )
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 1
    assert path.read_text() == original


def _sampled_runs(*stamps):
    return [{"id": i, "updated_at": s, "conclusion": "failure"} for i, s in enumerate(stamps)]


def test_refresh_stamps_the_newest_completed_pr_full_run(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"refreshed_at": "2026-01-01T00:00:00Z", "jobs": {}}))
    compute = _fake_compute(
        jobs={"quality-code": 1.0},
        sampled_runs=_sampled_runs(
            "2026-12-10T08:00:00Z", "2026-12-12T09:30:15Z", "2026-12-11T00:00:00Z"
        ),
    )
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    assert json.loads(path.read_text())["latest_pr_full_run_at"] == "2026-12-12T09:30:15Z"


def test_refresh_without_a_pr_full_run_leaves_the_stamp_absent(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"refreshed_at": "2026-01-01T00:00:00Z", "jobs": {}}))
    compute = _fake_compute(jobs={"quality-code": 1.0}, sampled_runs=[])
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    assert "latest_pr_full_run_at" not in json.loads(path.read_text())


def test_refresh_keeps_an_existing_stamp_when_no_newer_run_is_seen(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(
        json.dumps(
            {
                "refreshed_at": "2026-01-01T00:00:00Z",
                "latest_pr_full_run_at": "2026-12-12T09:30:15Z",
                "jobs": {},
            }
        )
    )
    none_seen = _fake_compute(jobs={"quality-code": 1.0}, sampled_runs=[])
    assert br.refresh_lane_durations(path, limit=10, compute=none_seen) == 0
    assert json.loads(path.read_text())["latest_pr_full_run_at"] == "2026-12-12T09:30:15Z"
    older = _fake_compute(
        jobs={"quality-code": 1.0}, sampled_runs=_sampled_runs("2026-12-01T00:00:00Z")
    )
    assert br.refresh_lane_durations(path, limit=10, compute=older) == 0
    assert json.loads(path.read_text())["latest_pr_full_run_at"] == "2026-12-12T09:30:15Z"


def test_a_refused_refresh_still_stamps_only_the_latest_run(tmp_path):
    path = tmp_path / "lane-durations.json"
    prior = {"refreshed_at": "2026-01-01T00:00:00Z", "concurrency": 20, "jobs": {"a": 1.0}}
    path.write_text(json.dumps(prior))
    compute = _fake_compute(
        jobs={"quality-code": 1.0},
        sampled_runs=_sampled_runs("2026-12-12T09:30:15Z"),
        stale_sample=["run 0 is 28.2 day(s) old"],
    )
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 1
    assert json.loads(path.read_text()) == {
        **prior,
        "latest_pr_full_run_at": "2026-12-12T09:30:15Z",
    }
    empty = _fake_compute(sampled_runs=_sampled_runs("2026-12-13T00:00:00Z"))
    assert br.refresh_lane_durations(path, limit=10, compute=empty) == 1
    assert json.loads(path.read_text())["latest_pr_full_run_at"] == "2026-12-13T00:00:00Z"
    assert json.loads(path.read_text())["jobs"] == {"a": 1.0}


def test_check_lane_durations_reports_a_stale_sample(tmp_path, capsys):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"jobs": {}, "units": {}}))
    compute = _fake_compute(stale_sample=["run 1 is 28.2 day(s) old"])
    assert br.check_lane_durations(path, limit=10, compute=compute) == 1
    assert "stale sample" in capsys.readouterr().err


def test_refresh_lane_durations_merges_and_preserves_untouched_fields(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(
        json.dumps(
            {
                "$comment": ["hello"],
                "refreshed_at": "2026-01-01T00:00:00Z",
                "concurrency": 20,
                "jobs": {"quality-code": 3.0},
                "units": {"pytest:x.py": 111.0},
                "defaultUnitMs": {"quality-pytest": 5000},
                "unitParallelism": {"quality-pytest": 4},
                "rebalanceConstraints": {"ops-tutorials": {"onLeg": [{"unit": "u", "leg": 3}]}},
            }
        )
    )
    compute = _fake_compute(
        jobs={"test-e2e-workers": 5.5},
        units={"e2e-workers:a.spec.ts": 2000.0},
        job_max_seconds={"Validate Promotion": {"observed_max_seconds": 300, "samples": 3}},
        unit_parallelism={"quality-pytest": 8},
    )
    rc = br.refresh_lane_durations(path, limit=10, compute=compute)
    assert rc == 0
    data = json.loads(path.read_text())
    assert data["$comment"] == ["hello"]
    assert data["concurrency"] == 20
    assert data["jobs"] == {"quality-code": 3.0, "test-e2e-workers": 5.5}
    assert data["units"] == {"pytest:x.py": 111.0, "e2e-workers:a.spec.ts": 2000.0}
    assert data["defaultUnitMs"] == {"quality-pytest": 5000}
    # DERIVED, not preserved: the computed 8 replaces the prior hand-written 4.
    assert data["unitParallelism"] == {"quality-pytest": 8}
    assert data["rebalanceConstraints"] == {"ops-tutorials": {"onLeg": [{"unit": "u", "leg": 3}]}}
    assert data["refreshed_at"] != "2026-01-01T00:00:00Z"
    assert data["job_max_seconds"]["jobs"]["Validate Promotion"]["observed_max_seconds"] == 300


def test_refresh_lane_durations_keeps_the_prior_parallelism_when_nothing_is_derived(
    tmp_path, capsys
):
    """CONTROL for the derivation: a refresh that derives nothing must not drop the key (check-lane-budget.ts would price quality-pytest as serial) and must say it kept it."""
    path = tmp_path / "lane-durations.json"
    path.write_text(
        json.dumps(
            {"concurrency": 20, "jobs": {}, "units": {}, "unitParallelism": {"quality-pytest": 4}}
        )
    )
    compute = _fake_compute(jobs={"quality-code": 1.0})
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    assert json.loads(path.read_text())["unitParallelism"] == {"quality-pytest": 4}
    assert "unitParallelism[quality-pytest] not derivable" in capsys.readouterr().err


def _write_pytest_lane_workflows(tmp_path, runs_on):
    workflows = tmp_path / ".github" / "workflows"
    workflows.mkdir(parents=True)
    (workflows / "ci.yml").write_text(_FIXTURE_CI_YML, encoding="utf-8")
    (workflows / "ci-quality.yml").write_text(
        "jobs:\n  quality-pytest:\n    name: Pytest (${{ matrix.shard }}/3)\n    runs-on: %s\n"
        % runs_on,
        encoding="utf-8",
    )
    (workflows / "ct-tests.yml").write_text(_FIXTURE_CT_TESTS_YML, encoding="utf-8")
    return tmp_path


def test_derive_unit_parallelism_reads_the_lane_runner_label(tmp_path):
    root = _write_pytest_lane_workflows(tmp_path, "ubuntu-24.04")
    assert br.lane_runner_labels(root, "ci.yml")["quality-pytest"] == "ubuntu-24.04"
    assert br.derive_unit_parallelism(root, "ci.yml") == {"quality-pytest": 4}
    # The count follows the table, not a literal in the derivation: a label the table sizes at 8 yields 8.
    original = dict(br.RUNNER_VCPUS)
    br.RUNNER_VCPUS["ubuntu-24.04"] = 8
    try:
        assert br.derive_unit_parallelism(root, "ci.yml") == {"quality-pytest": 8}
    finally:
        br.RUNNER_VCPUS.clear()
        br.RUNNER_VCPUS.update(original)


def test_derive_unit_parallelism_omits_a_lane_whose_label_has_no_known_vcpu_count(tmp_path):
    root = _write_pytest_lane_workflows(tmp_path, "self-hosted-mystery")
    assert br.derive_unit_parallelism(root, "ci.yml") == {}


def test_derive_unit_parallelism_matches_the_real_workflow():
    """The committed ci-quality.yml's quality-pytest label is one the table can size."""
    assert br.derive_unit_parallelism(paths.repo_root()).get("quality-pytest") == 4


def test_refresh_lane_durations_dry_run_never_writes(tmp_path):
    path = tmp_path / "lane-durations.json"
    original = json.dumps({"refreshed_at": None, "concurrency": 20, "jobs": {}, "units": {}})
    path.write_text(original)
    compute = _fake_compute(jobs={"test-e2e-workers": 5.5})
    rc = br.refresh_lane_durations(path, limit=10, dry_run=True, compute=compute)
    assert rc == 0
    assert path.read_text() == original


def test_refresh_lane_durations_refuses_to_stamp_when_nothing_was_measured(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20, "jobs": {}, "units": {}}))
    compute = _fake_compute()  # everything empty
    rc = br.refresh_lane_durations(path, limit=10, compute=compute)
    assert rc == 1
    assert json.loads(path.read_text())["refreshed_at"] is None


def test_refresh_lane_durations_warns_per_missing_lane_never_silently(tmp_path, capsys):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20, "jobs": {}, "units": {}}))
    compute = _fake_compute(
        jobs={"test-e2e-workers": 5.0}, missing_artifact_lanes=["ops-tutorials"]
    )
    rc = br.refresh_lane_durations(path, limit=10, compute=compute)
    assert rc == 0
    assert "ops-tutorials" in capsys.readouterr().err


# --------------------------------------------------------------------------- check_lane_durations ---------------------------------------------------------------------------


def _committed(**overrides):
    base = {"refreshed_at": "2026-01-01T00:00:00Z", "concurrency": 20, "jobs": {}, "units": {}}
    base.update(overrides)
    return base


def test_check_lane_durations_passes_when_nothing_drifted_and_nothing_is_over_budget(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed(jobs={"test-e2e-workers": 5.5})))
    compute = _fake_compute(jobs={"test-e2e-workers": 5.5})
    assert br.check_lane_durations(path, limit=10, compute=compute) == 0


def test_check_lane_durations_fails_on_a_leg_over_12_minutes(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed(jobs={"test-e2e-workers": 12.1})))
    compute = _fake_compute(jobs={"test-e2e-workers": 12.1})
    assert br.check_lane_durations(path, limit=10, compute=compute) == 1


def test_check_lane_durations_fails_on_26_percent_drift_not_24_percent(tmp_path):
    """Committed 8.0m against a measured 10.08m (26%, over) / 9.92m (24%, under) -- both measurements stay under the 12-minute per-leg budget on their own, so only `drift_finding` is at play here, not `leg_over_budget_finding`."""
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed(jobs={"test-e2e-workers": 8.0})))

    over = br.check_lane_durations(
        path, limit=10, compute=_fake_compute(jobs={"test-e2e-workers": 8.0 * 1.26})
    )
    assert over == 1

    under = br.check_lane_durations(
        path, limit=10, compute=_fake_compute(jobs={"test-e2e-workers": 8.0 * 1.24})
    )
    assert under == 0


# --------------------------------------------------------------------------- the unit drift rule: evidence, persistence, materiality (worklist #f67c1612) ---------------------------------------------------------------------------

# The check:ci-budget-freshness reds of 2026-10-13, whole: every sample of the seven artifact-bearing runs and the committed table of each red (the fixture's own `$comment` says how it was cut).
DRIFT_FIXTURE = json.loads(
    (paths.repo_root() / ".ci/rediacc_ci/tests/fixtures/budget_drift/20261013.json").read_text(
        encoding="utf-8"
    )
)
DRIFT_UNITS: list[str] = DRIFT_FIXTURE["units"]
DRIFT_LEGS = {u: leg for u, leg in zip(DRIFT_UNITS, DRIFT_FIXTURE["legs"], strict=True) if leg}
PYTEST_WIDE = {"quality-pytest": 4}
ALL_RUNS = [run["id"] for run in DRIFT_FIXTURE["runs"]]
GUARDS = "pytest:.claude/rediacc_hooks/tests/test_guards_differential.py"
LICENSE_E2E = "pytest:.ci/rediacc_ci/tests/test_private_license_e2e.py"
CLEANUP_VERSIONS = "pytest:.ci/rediacc_ci/tests/test_housekeeping_cleanup_versions.py"
PRF_MATRIX = "account-e2e:20-config-storage/20-11-prf-provider-matrix.test.ts"
# What is left of each red under the rule, by finding key: nothing of the morning, and five findings that two runs agree on or that name a missing row.
REAL_FINDINGS = {
    "morning": [],
    "run-38409515814": [
        "lane-durations:drift:unit:%s" % PRF_MATRIX,
        "lane-durations:drift:leg-sum:test-account-e2e-leg-2/4",
        "lane-durations:unpriced-unit:%s" % LICENSE_E2E,
    ],
    "after-ebae07c7e": [
        "lane-durations:drift:unit:%s" % CLEANUP_VERSIONS,
        "lane-durations:drift:unit:tutorial:delta-transfer",
    ],
}


def _table(revision: str) -> dict[str, float]:
    """The fixture's committed `units` at one revision."""
    row = DRIFT_FIXTURE["tables"][revision]
    return {u: float(ms) for u, ms in zip(DRIFT_UNITS, row, strict=True) if ms is not None}


def _samples(run_ids: list[int]) -> dict[str, list[list[float]]]:
    """`{unit: one sample list per run}` over the fixture runs named, newest run first."""
    per_run: dict[str, list[list[float]]] = {}
    for run in DRIFT_FIXTURE["runs"]:
        if run["id"] in run_ids:
            for position, samples in run["samples"].items():
                per_run.setdefault(DRIFT_UNITS[int(position)], []).append(samples)
    return per_run


def _window_stats(run_ids: list[int]) -> dict[str, dict[str, float]]:
    return {u: _runs(*per_run) for u, per_run in _samples(run_ids).items()}


def _fixture_tree(tmp_path, units: dict[str, float]):
    """A tree holding a lane-durations.json with `units` and the fixture's shard manifests, so the real check reads the fixture's legs."""
    config = tmp_path / ".ci" / "config"
    (config / "shards").mkdir(parents=True, exist_ok=True)
    by_lane: dict[str, dict[int, list[str]]] = {}
    for unit_id, label in DRIFT_LEGS.items():
        lane, _, leg = label.partition(" leg ")
        by_lane.setdefault(lane, {}).setdefault(int(leg.split("/")[0]), []).append(unit_id)
    for lane, by_leg in by_lane.items():
        manifest = {
            "of": len(by_leg),
            "legs": [{"index": i, "ids": by_leg[i]} for i in sorted(by_leg)],
        }
        (config / "shards" / ("%s.json" % lane)).write_text(json.dumps(manifest))
    path = config / "lane-durations.json"
    path.write_text(
        json.dumps(
            _committed(
                units=units,
                unitParallelism=DRIFT_FIXTURE["unitParallelism"],
                defaultUnitMs=DRIFT_FIXTURE["defaultUnitMs"],
            )
        )
    )
    return path


def _judge(table: dict[str, float], unit_stats: dict[str, dict[str, float]], root) -> list[str]:
    """Every unit finding the check makes of a table and a sample: drift, leg sums and unpriced units, as keys."""
    committed = {
        "units": table,
        "unitParallelism": DRIFT_FIXTURE["unitParallelism"],
        "defaultUnitMs": DRIFT_FIXTURE["defaultUnitMs"],
    }
    findings, _shape = br.unit_drift_findings(
        table, unit_stats, parallelism=DRIFT_FIXTURE["unitParallelism"], legs=DRIFT_LEGS
    )
    return [f.key for f in [*findings, *br.unpriced_unit_findings(committed, unit_stats, root)]]


def _runs(*per_run: list[float]) -> dict[str, float]:
    """`br.unit_run_stats` for one unit, one list of samples (ms) per sampled run, newest run first."""
    st = br.unit_run_stats(per_run)
    assert st is not None
    return st


def _measured(unit_stats: dict[str, dict[str, float]]) -> dict[str, Any]:
    """The `units` and `unit_stats` a compute returns for these records."""
    return {"units": {u: st["p90"] for u, st in unit_stats.items()}, "unit_stats": unit_stats}


def _retired_rule(was: float, runs: list[list[float]], faster_floor: int) -> str | None:
    """The rule this one replaces, as it stood on 2026-10-13: slower on the pooled median at ANY sample count, faster on the pooled max from `faster_floor` samples, each over 25% and 5 s."""
    pooled = [ms for run in runs for ms in run]
    st = _stats(pooled)
    if st["median"] - was >= 5000 and (st["median"] - was) / was > 0.25:
        return "slower"
    if len(pooled) >= faster_floor and was - st["max"] >= 5000 and (was - st["max"]) / was > 0.25:
        return "faster"
    return None


def _stats(samples_ms: list[float]) -> dict[str, float]:
    """`br.stats` for a non-empty sample, typed as present."""
    st = br.stats(samples_ms)
    assert st is not None
    return st


def test_the_materiality_floor_is_the_lane_budget_gates_own_advisory_threshold():
    """`MATERIAL_LEG_MS` is not a number chosen here: it is the leg difference below which check-lane-budget.ts does not advise a rebalance. Read from that file, so a change there reds this test instead of leaving two thresholds."""
    source = (paths.repo_root() / "scripts/gates/check-lane-budget.ts").read_text(encoding="utf-8")
    found = re.findall(r"^export const REBALANCE_ADVISORY_MIN = ([0-9.]+);$", source, re.MULTILINE)
    assert len(found) == 1, found
    assert float(found[0]) * 60_000 == br.MATERIAL_LEG_MS
    assert br.MIN_DRIFT_RUNS >= 2, "one run is one runner: a verdict on one is the retired rule"


def test_unit_run_stats_counts_runs_and_reads_the_newest_ones():
    st = _runs([300.0], [100.0], [200.0])
    assert (st["runs"], st["n"], st["median"], st["max"]) == (3, 3, 200.0, 300.0)
    assert st["recent_low"] == 100.0, (
        "the lowest of the newest MIN_DRIFT_RUNS runs, not of the window"
    )
    # A run with several samples (an E2E file on five distros) is ONE run, read as its own median.
    many = _runs([10.0, 20.0, 90.0], [40.0])
    assert (many["runs"], many["n"], many["recent_low"]) == (2, 4, 20.0)
    one = _runs([50.0])
    assert one["runs"] == 1
    assert "recent_low" not in one
    assert br.unit_run_stats([]) is None
    assert br.unit_run_stats([[]]) is None


def test_material_move_needs_the_ratio_and_the_leg_wall():
    assert br.material_move(100_000.0, 140_000.0, 1) is True  # 40%, 40 s of a serial leg
    assert (
        br.material_move(100_000.0, 140_000.0, 4) is False
    )  # the same file 4 wide: 10 s of leg wall
    assert br.material_move(100_000.0, 124_000.0, 1) is False  # 24 s
    assert br.material_move(1_000_000.0, 1_200_000.0, 1) is False  # 200 s and 20%
    assert br.material_move(0.0, 31_000.0, 1) is True  # a committed zero has no ratio
    assert br.material_move(0.0, 29_000.0, 1) is False


def _retired_reds(name: str) -> dict[str, str]:
    """The units the retired rule reports in one fixture window, and which side fired."""
    window = DRIFT_FIXTURE["windows"][name]
    table = _table(window["table"])
    floor = window["retired_faster_floor"]
    verdicts = {
        u: _retired_rule(table[u], per_run, floor)
        for u, per_run in _samples(window["runs"]).items()
        if u in table
    }
    return {u: side for u, side in verdicts.items() if side}


@pytest.mark.parametrize(
    ("name", "retired"), [("morning", 26), ("run-38409515814", 17), ("after-ebae07c7e", 14)]
)
def test_the_three_reds_of_2026_10_13_replayed(name, retired, tmp_path, capsys):
    """Each window is one real red, whole. The retired rule reports the count the day's logs show (17 on run 38409515814, 14 one run after ebae07c7e). Under the rule none of those units is a finding, and what is left is `REAL_FINDINGS`, each of which the controls below take apart."""
    window = DRIFT_FIXTURE["windows"][name]
    reported = _retired_reds(name)
    assert len(reported) == retired
    table = _table(window["table"])
    unit_stats = _window_stats(window["runs"])
    path = _fixture_tree(tmp_path, table)
    keys = _judge(table, unit_stats, tmp_path)
    assert sorted(_normal(k) for k in keys) == sorted(_normal(k) for k in REAL_FINDINGS[name])
    for unit_id in reported:
        assert not any(k.endswith(br.key_part(unit_id)) for k in keys), unit_id
    # The same verdict through the real check, reading the legs from the tree's shard manifests.
    rc = br.check_lane_durations(path, limit=10, compute=_fake_compute(**_measured(unit_stats)))
    assert rc == (1 if REAL_FINDINGS[name] else 0)
    captured = capsys.readouterr()
    assert sorted(_normal(k) for k in _keys(captured.err)) == sorted(
        _normal(k) for k in REAL_FINDINGS[name]
    )


def _normal(key: str) -> str:
    """A finding key with its subject cut to the key alphabet, so a test can spell a unit id as it is written."""
    head, _, subject = key.partition(":drift:unit:")
    if subject:
        return "%s:drift:unit:%s" % (head, br.key_part(subject))
    head, _, subject = key.partition(":unpriced-unit:")
    if subject:
        return "%s:unpriced-unit:%s" % (head, br.key_part(subject))
    return key


def test_what_the_three_reds_were_made_of():
    """Why they were red, read off the samples: the slower side fired on one or two samples, and the faster side fired on units the refresh had refused to lower."""
    run = _retired_reds("run-38409515814")
    samples = _samples(DRIFT_FIXTURE["windows"]["run-38409515814"]["runs"])
    slower = [u for u, side in run.items() if side == "slower"]
    assert len(slower) == 15
    counts = [sum(len(per_run) for per_run in samples[u]) for u in slower]
    assert max(counts) == 2
    assert counts.count(1) == 11
    after = _retired_reds("after-ebae07c7e")
    assert sum(1 for side in after.values() if side == "faster") == 12
    # 25 of the morning's 26 were a speedup read from ONE cancelled run.
    morning = _retired_reds("morning")
    assert sum(1 for side in morning.values() if side == "faster") == 25
    assert len(DRIFT_FIXTURE["windows"]["morning"]["runs"]) == 1


def test_control_the_lanes_largest_file_slower_on_two_runs_is_red(tmp_path, capsys):
    """REAL, and the kind the table is for: test_guards_differential.py, 447 s committed at a72c3f71c, ran 586 s on run 38389205702 and 598 s on run 38409515814. One run of it is evidence on its way, named and not red; the second run makes it a finding."""
    was = _table("a72c3f71c")[GUARDS]
    newest, older = _samples(ALL_RUNS)[GUARDS]
    assert (was, older, newest) == (447215.0, [585869], [598158])
    once, shape = br.unit_drift_findings(
        {GUARDS: was}, {GUARDS: _runs(older)}, parallelism=PYTEST_WIDE
    )
    assert once == []
    assert (shape["judged"], shape["thin"]) == (0, 1)
    assert len(shape["pending"]) == 1
    assert GUARDS in shape["pending"][0]
    twice, shape = br.unit_drift_findings(
        {GUARDS: was}, {GUARDS: _runs(newest, older)}, parallelism=PYTEST_WIDE
    )
    assert [_normal(f.key) for f in twice if ":unit:" in f.key] == [
        "lane-durations:drift:unit:%s" % br.key_part(GUARDS)
    ]
    assert "31% slower, 35 s of leg wall at 4 at once" in twice[0]
    assert "each of the newest 2" in twice[0]
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed(units={GUARDS: was}, unitParallelism=PYTEST_WIDE)))
    stats = {GUARDS: _runs(newest, older)}
    assert br.check_lane_durations(path, limit=10, compute=_fake_compute(**_measured(stats))) == 1
    assert "2 sampled run(s)" in capsys.readouterr().err
    # In the day as it went, the table of a72c3f71c against every run: this file is among the findings.
    keys = _judge(_table("a72c3f71c"), _window_stats(ALL_RUNS), tmp_path)
    assert "lane-durations:drift:unit:%s" % br.key_part(GUARDS) in [_normal(k) for k in keys]


def test_control_a_file_three_times_slower_that_moves_its_leg_is_red():
    """PLANTED: a 100 s pytest file at 300 s, 50 s of leg wall on a leg 4 wide. Red on two agreeing runs; on one run, and on one slow run beside a normal one, it is not."""
    unit = "pytest:.ci/rediacc_ci/tests/test_planted_slow.py"
    committed = {unit: 100_000.0}

    def judge(*per_run):
        return br.unit_drift_findings(committed, {unit: _runs(*per_run)}, parallelism=PYTEST_WIDE)[
            0
        ]

    red = judge([300_000.0], [300_000.0])
    assert len([f for f in red if f.startswith("unit ")]) == 1
    assert "200% slower, 50 s of leg wall at 4 at once" in red[0]
    assert judge([300_000.0]) == [], "one run is one runner"
    assert judge([300_000.0], [100_000.0]) == [], (
        "one slow run beside a normal one is not persistence"
    )
    assert judge([100_000.0], [300_000.0], [300_000.0]) == [], "the newest run is back to normal"
    # The same threefold move on a 30 s file is 15 s of leg wall: no reader acts on it, so the unit is not a finding.
    small = "pytest:.ci/rediacc_ci/tests/test_planted_small.py"
    stats = {small: _runs([90_000.0], [90_000.0])}
    assert br.unit_drift_findings({small: 30_000.0}, stats, parallelism=PYTEST_WIDE)[0] == []
    # And on a lane that runs one unit at a time the same 60 s IS the leg's wall.
    serial = "account-e2e:12-billing/12-01-subscription-renewal.test.ts"
    stats = {serial: _runs([90_000.0], [90_000.0])}
    assert (
        len(br.unit_drift_findings({serial: 30_000.0}, stats)[0]) == 2
    )  # the unit and its lane sum


def test_control_many_small_moves_in_one_leg_are_red_as_the_leg_sum():
    """PLANTED: 40 pytest files of 20 s each all 30% slower on two runs. Each moves 1.5 s of leg wall, so no unit is a finding; their leg moves 60 s and 30%, and the leg is."""
    committed = {"pytest:t%02d.py" % i: 20_000.0 for i in range(40)}
    legs = dict.fromkeys(committed, "quality-pytest leg 2/3")
    slower = {u: _runs([26_000.0], [26_000.0]) for u in committed}
    findings, shape = br.unit_drift_findings(committed, slower, parallelism=PYTEST_WIDE, legs=legs)
    assert [f.key for f in findings] == ["lane-durations:drift:leg-sum:quality-pytest-leg-2/3"]
    assert "30% slower, 60 s of leg wall at 4 at once" in findings[0]
    assert (shape["judged"], shape["sums"]) == (40, 1)
    # 20% is under the ratio, and one normal run among the two is not persistence.
    under = {u: _runs([24_000.0], [24_000.0]) for u in committed}
    assert br.unit_drift_findings(committed, under, parallelism=PYTEST_WIDE, legs=legs)[0] == []
    mixed = {u: _runs([26_000.0], [20_000.0]) for u in committed}
    assert br.unit_drift_findings(committed, mixed, parallelism=PYTEST_WIDE, legs=legs)[0] == []
    # The same units spread over two legs move each leg 30 s: both legs are named, which a lane sum would have folded into one.
    halves = {u: "quality-pytest leg %d/3" % (1 + i % 2) for i, u in enumerate(sorted(committed))}
    keys = [
        f.key
        for f in br.unit_drift_findings(committed, slower, parallelism=PYTEST_WIDE, legs=halves)[0]
    ]
    assert keys == [
        "lane-durations:drift:leg-sum:quality-pytest-leg-1/3",
        "lane-durations:drift:leg-sum:quality-pytest-leg-2/3",
    ]
    # A lane too small to move a leg by half a minute cannot drift on the ratio alone.
    tiny = {"tutorial:a": 3000.0, "tutorial:b": 2500.0, "tutorial:c": 3000.0}
    grown = {u: _runs([v * 1.3], [v * 1.3]) for u, v in tiny.items()}
    assert br.unit_drift_findings(tiny, grown)[0] == []


def test_control_a_real_leg_over_estimated_by_a_third_is_red():
    """REAL: Account E2E leg 2 of 4 at a72c3f71c. Two runs agree its 25 units take 339 s against 514 s committed, by their slowest samples. On the newest of those runs alone the same leg is thin, which was the morning's red."""
    window = DRIFT_FIXTURE["windows"]["run-38409515814"]
    leg = "test-account-e2e leg 2/4"
    table = {u: ms for u, ms in _table(window["table"]).items() if DRIFT_LEGS.get(u) == leg}
    unit_stats = {u: st for u, st in _window_stats(window["runs"]).items() if u in table}
    findings, shape = br.unit_drift_findings(table, unit_stats, legs=DRIFT_LEGS)
    assert shape["judged"] == 25
    sums = [f for f in findings if ":leg-sum:" in f.key]
    assert [f.key for f in sums] == ["lane-durations:drift:leg-sum:test-account-e2e-leg-2/4"]
    assert "34% faster, 175 s of leg wall" in sums[0]
    one = {u: _runs(_samples(window["runs"])[u][0]) for u in table}
    assert br.unit_drift_findings(table, one, legs=DRIFT_LEGS)[0] == []


def test_faster_needs_every_run_of_the_window_to_agree():
    unit = "pytest:.ci/rediacc_ci/tests/test_housekeeping_cleanup_versions.py"
    committed = {unit: 299_571.0}
    # REAL: 115 s and 124 s on the two runs that measured it, against 300 s committed.
    agreed = {unit: _runs([124_256.0], [115_300.0])}
    findings = br.unit_drift_findings(committed, agreed, parallelism=PYTEST_WIDE)[0]
    assert len([f for f in findings if f.startswith("unit ") and "faster" in f]) == 1
    # One old run still in the window holds the slowest sample, so the window does not agree yet.
    rolling = {unit: _runs([124_256.0], [115_300.0], [299_000.0])}
    assert br.unit_drift_findings(committed, rolling, parallelism=PYTEST_WIDE)[0] == []
    assert (
        br.unit_drift_findings(committed, {unit: _runs([124_256.0])}, parallelism=PYTEST_WIDE)[0]
        == []
    )


def test_one_more_run_cannot_make_a_finding_on_its_own():
    """The pre-push check and the CI step read windows one run apart: the push itself completes or cancels a run in between. Whatever that one run measured, it cannot turn a green window red by itself, in either direction."""
    committed = {"pytest:big.py": 400_000.0, "account-e2e:a.test.ts": 60_000.0}
    window = {
        "pytest:big.py": ([410_000.0], [390_000.0]),
        "account-e2e:a.test.ts": ([61_000.0], [59_000.0]),
    }

    def judge(extra):
        stats = {
            u: _runs(*(([extra * committed[u]],) if extra else ()), *runs)
            for u, runs in window.items()
        }
        return br.unit_drift_findings(committed, stats, parallelism=PYTEST_WIDE)[0]

    assert judge(None) == []
    for factor in (0.01, 0.5, 0.74, 1.26, 1.4, 3.0, 50.0):
        assert judge(factor) == [], factor
    # CONTROL: the same extreme run, once a second run agrees with it, is a finding for each unit.
    stats = {
        u: _runs([3.0 * committed[u]], [3.0 * committed[u]], *runs) for u, runs in window.items()
    }
    agreed = br.unit_drift_findings(committed, stats, parallelism=PYTEST_WIDE)[0]
    assert len([f for f in agreed if f.startswith("unit ")]) == 2


def test_control_a_new_slow_unit_with_no_row_is_red_on_one_run(tmp_path, capsys):
    """REAL: test_private_license_e2e.py had no row at a72c3f71c and ran 173 s on run 38389205702, which the lane budget priced at the 23.4 s lane default. That is a fact about the table, so one run is enough."""
    assert LICENSE_E2E not in _table("a72c3f71c")
    stats = {LICENSE_E2E: _runs(*_samples([38389205702])[LICENSE_E2E])}
    assert stats[LICENSE_E2E]["runs"] == 1
    table = _committed(
        units={}, defaultUnitMs=DRIFT_FIXTURE["defaultUnitMs"], unitParallelism=PYTEST_WIDE
    )
    findings = br.unpriced_unit_findings(table, stats, tmp_path)
    assert [_normal(f.key) for f in findings] == [
        "lane-durations:unpriced-unit:%s" % br.key_part(LICENSE_E2E)
    ]
    assert "37 s of leg wall at 4 at once" in findings[0]
    path = tmp_path / ".ci" / "config" / "lane-durations.json"
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps(table))
    assert br.check_lane_durations(path, limit=10, compute=_fake_compute(**_measured(stats))) == 1
    assert "has no row in the table" in capsys.readouterr().err
    # A new file near the lane default moves no leg: the default prices it well enough.
    near = {LICENSE_E2E: _runs([60_000.0])}
    assert br.unpriced_unit_findings(table, near, tmp_path) == []
    # With its row written (what the refresh does at any count) it is no longer unpriced.
    priced = {**table, "units": {LICENSE_E2E: stats[LICENSE_E2E]["p90"]}}
    assert br.unpriced_unit_findings(priced, stats, tmp_path) == []
    # A unit its lane's manifest does not name is the coverage gate's: a refresh prunes its row, so this finding has no way to clear.
    shards = tmp_path / ".ci" / "config" / "shards"
    shards.mkdir(parents=True)
    (shards / "quality-pytest.json").write_text(
        json.dumps({"of": 1, "legs": [{"index": 1, "ids": []}]})
    )
    assert br.unpriced_unit_findings(table, stats, tmp_path) == []
    (shards / "quality-pytest.json").write_text(
        json.dumps({"of": 1, "legs": [{"index": 1, "ids": [LICENSE_E2E]}]})
    )
    assert len(br.unpriced_unit_findings(table, stats, tmp_path)) == 1


def test_a_refresh_rewrites_a_unit_only_on_the_evidence_the_check_judges():
    one = _runs([20_000.0])
    two = _runs([20_000.0], [19_000.0])
    committed = {"a": 40_000.0, "b": 40_000.0, "c": 10_000.0, "d": 10_000.0, "kept": 7.0}
    measured = {"a": 20_000.0, "b": 20_000.0, "c": 20_000.0, "d": 20_000.0, "new": 5.0}
    stats = {"a": one, "b": two, "c": one, "d": two, "new": one}
    assert br.refreshed_units(committed, measured, stats) == {
        "a": 40_000.0,  # one run and faster: kept
        "b": 20_000.0,  # CONTROL: two runs lower it
        "c": 10_000.0,  # one run and slower: kept too, which the retired refresh wrote
        "d": 20_000.0,  # CONTROL: two runs raise it
        "kept": 7.0,
        "new": 5.0,  # a unit new to the table is written from one run
    }
    assert br.refreshed_units({"a": 1.0}, {"a": 2.0}, {}) == {"a": 1.0}, (
        "no evidence record is no evidence"
    )


def _refreshed(
    table: dict[str, float], unit_stats: dict[str, dict[str, float]]
) -> dict[str, float]:
    measured = {u: st["p90"] for u, st in unit_stats.items()}
    return br.refreshed_units(table, measured, unit_stats)


@pytest.mark.parametrize("name", ["morning", "run-38409515814", "after-ebae07c7e"])
def test_a_check_after_a_refresh_on_the_same_sample_is_green(name, tmp_path):
    """The property that ends the refresh-then-red loop: the table a refresh writes from a sample has no unit, leg or unpriced finding on that sample. Driven through the real refresh and the real check over each of the three real windows."""
    window = DRIFT_FIXTURE["windows"][name]
    unit_stats = _window_stats(window["runs"])
    path = _fixture_tree(tmp_path, _table(window["table"]))
    compute = _fake_compute(jobs={"quality-pytest": 1.0}, **_measured(unit_stats))
    assert br.check_lane_durations(path, limit=10, compute=compute) == (
        1 if REAL_FINDINGS[name] else 0
    )
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    assert br.check_lane_durations(path, limit=10, compute=compute) == 0
    written = json.loads(path.read_text())["units"]
    thin = [u for u, st in unit_stats.items() if st["runs"] < br.MIN_DRIFT_RUNS]
    before = _table(window["table"])
    assert all(written[u] == before[u] for u in thin if u in before), "a thin unit kept its value"


def test_the_day_replayed_reds_twice_on_real_findings_and_then_holds(tmp_path):
    """2026-10-13 from the table before the morning fix, one window per artifact-bearing run, refreshing on each red as the session did. The retired rule and refresh gave three reds of 1, 17 and 14 findings (measured with the module as it stood at 25abff96f). The rule gives two, three findings each, all of them moves two runs agree on or a missing row."""
    table = _table("a80b5663a^")
    reds: list[list[str]] = []
    for position in range(len(ALL_RUNS) - 1, -1, -1):
        unit_stats = _window_stats(ALL_RUNS[position:])
        keys = _judge(table, unit_stats, tmp_path)
        if keys:
            reds.append(sorted(_normal(k) for k in keys))
            table = _refreshed(table, unit_stats)
            assert _judge(table, unit_stats, tmp_path) == []
    assert [len(keys) for keys in reds] == [3, 3]
    assert reds[0] == sorted(_normal(k) for k in REAL_FINDINGS["run-38409515814"])
    assert reds[1] == sorted(
        "lane-durations:drift:unit:%s" % br.key_part(u)
        for u in (GUARDS, CLEANUP_VERSIONS, "tutorial:delta-transfer")
    )
    # The table that day ends on, judged on every window one run away from the full one: dropping any single run changes no verdict.
    for dropped in ALL_RUNS:
        window = [run for run in ALL_RUNS if run != dropped]
        assert _judge(table, _window_stats(window), tmp_path) == [], dropped
    # And a table refreshed WITHOUT the newest run, then judged with it (the pre-push check followed by the CI step), holds as well once the real findings are written.
    earlier = _refreshed(table, _window_stats(ALL_RUNS[1:]))
    assert _judge(earlier, _window_stats(ALL_RUNS), tmp_path) == []


def test_the_verdict_prints_what_it_judged_and_which_runs(tmp_path, capsys):
    """A green that judged nothing has to look different from a green that judged the table: the counts and the sampled runs are printed either way, with the `--as-of` that reads the same sample again."""
    path = tmp_path / "lane-durations.json"
    path.write_text(
        json.dumps(_committed(units={"pytest:a.py": 10_000.0, "pytest:b.py": 10_000.0}))
    )
    stats = {"pytest:a.py": _runs([10_000.0], [10_000.0]), "pytest:b.py": _runs([10_000.0])}
    sampled = [
        {"id": 2, "updated_at": "2026-10-13T15:05:49Z"},
        {"id": 1, "updated_at": "2026-10-13T12:13:00Z"},
    ]
    compute = _fake_compute(sampled_runs=sampled, **_measured(stats))
    assert br.check_lane_durations(path, limit=10, compute=compute) == 0
    out = capsys.readouterr().out
    assert (
        "2 unit(s) measured: 1 judged in 1 leg sum(s), 1 thin (fewer than 2 sampled runs, not judged), 0 with no row in the table."
        in out
    )
    assert (
        "sample: 2 run(s), newest first: 2 1. The same sample again: --check --as-of 2026-10-13T15:05:49Z"
        in out
    )
    # A compute that returns units with no evidence record judges none of them, and says so.
    bare = _fake_compute(units={"pytest:a.py": 99_000_000.0})
    assert br.check_lane_durations(path, limit=10, compute=bare) == 0
    assert "1 unit(s) measured: 0 judged in 0 leg sum(s), 1 thin" in capsys.readouterr().out


def test_as_of_bounds_the_sample_to_the_runs_completed_by_then(monkeypatch):
    runs = [
        {"id": 1, "created_at": "2026-10-13T04:00:00Z", "updated_at": "2026-10-13T04:27:00Z"},
        {"id": 2, "created_at": "2026-10-13T11:17:00Z", "updated_at": "2026-10-13T12:13:00Z"},
        # Created before run 2 finished, completed after: a run the push cancelled.
        {"id": 3, "created_at": "2026-10-13T12:00:00Z", "updated_at": "2026-10-13T15:05:00Z"},
        {"id": 4, "created_at": "2026-10-13T13:00:00Z"},
    ]
    seen: list[str] = []

    def fake_api_json(path, **_kw):
        seen.append(path)
        return {"workflow_runs": runs}

    monkeypatch.setattr(br.gh_retry, "api_json", fake_api_json)
    now = br._iso_to_epoch("2026-10-13T16:00:00Z")
    live = br.fetch_runs("o/r", "ci.yml", "pull_request", None, "completed", 2, now=now)
    assert [r["id"] for r in live] == [4, 3]
    assert "per_page=2&" in seen[-1]
    as_of = br._iso_to_epoch("2026-10-13T12:13:00Z")
    bound = br.fetch_runs(
        "o/r", "ci.yml", "pull_request", None, "completed", 2, now=now, as_of=as_of
    )
    assert [r["id"] for r in bound] == [2, 1], (
        "run 3 had not completed, and run 4 names no completion"
    )
    assert "per_page=100&" in seen[-1], (
        "the runs wanted sit behind newer ones, so the page is the largest"
    )
    assert br.completed_by(runs[3], None) is True
    assert br.completed_by(runs[3], as_of) is False


def test_as_of_reaches_the_check_and_the_refresh_and_refuses_a_time_with_no_zone(
    tmp_path, monkeypatch
):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed()))
    got: list[tuple[str, object]] = []

    def check(*_args, **kw):
        got.append(("check", kw.get("as_of")))
        return 0

    def refresh(*_args, **kw):
        got.append(("refresh", kw.get("as_of")))
        return 0

    monkeypatch.setattr(br, "check_lane_durations", check)
    monkeypatch.setattr(br, "refresh_lane_durations", refresh)
    stamp = br._iso_to_epoch("2026-10-13T12:13:00Z")
    assert br.main(["--check", "--lane-durations", str(path)]) == 0
    assert (
        br.main(["--check", "--lane-durations", str(path), "--as-of", "2026-10-13T12:13:00Z"]) == 0
    )
    assert br.main(["--refresh", "--dry-run", "--as-of", "2026-10-13T14:13:00+02:00"]) == 0
    assert got == [("check", None), ("check", stamp), ("refresh", stamp)]
    for bad in ("2026-10-13T12:13:00", "yesterday"):
        with pytest.raises(SystemExit) as exc:
            br.main(["--check", "--as-of", bad])
        assert exc.value.code == 2
    assert len(got) == 3, "a refused --as-of reads nothing"


def test_the_sample_bound_reaches_the_compute_only_when_one_is_set(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed()))
    seen: list[dict[str, object]] = []

    def compute(_repo, _workflow, _branch, _limit, **kw):
        seen.append(kw)
        return _fake_compute(sampled_runs=[{"id": 5, "updated_at": "2026-10-13T12:00:00Z"}])(
            None, None, None, None
        )

    assert br.check_lane_durations(path, limit=10, compute=compute) == 0
    assert br.check_lane_durations(path, limit=10, compute=compute, as_of=1_800_000_000.0) == 0
    assert seen == [{}, {"as_of": 1_800_000_000.0}]
    line = br.sample_line(
        {"sampled_runs": [{"id": 5, "updated_at": "2026-10-13T12:00:00Z"}]}, 1_800_000_000.0
    )
    assert "completed by 2027-01-15T08:00:00Z" in line
    assert br.sample_line({}, None) == "sample: the measurement names no run."


def test_collect_unit_durations_keeps_which_run_each_sample_came_from():
    by_id = {"1": 100, "2": 200, "3": 300}

    def fake_list(_repo, run_id):
        ids = ("1", "2") if run_id == 9 else ("3",)
        return [{"id": i, "name": "unit-durations-test-e2e-workers-x%s-sha" % i} for i in ids]

    by_run: dict[str, dict[int, list[float]]] = {}
    per_lane, _missing = br.collect_unit_durations(
        GH_REPO,
        [9, 7],
        ["test-e2e-workers"],
        list_artifacts=fake_list,
        download=lambda _repo, artifact_id: _duration_blob(by_id[artifact_id]),
        by_run=by_run,
    )
    assert per_lane["test-e2e-workers"] == {"e2e-workers:a.spec.ts": [100.0, 200.0, 300.0]}
    assert by_run == {"e2e-workers:a.spec.ts": {9: [100.0, 200.0], 7: [300.0]}}
    assert list(by_run["e2e-workers:a.spec.ts"]) == [9, 7], (
        "run order is the caller's, newest first"
    )
    st = br.unit_run_stats(list(by_run["e2e-workers:a.spec.ts"].values()))
    assert st is not None
    assert (st["runs"], st["n"]) == (2, 3)


def test_unit_legs_reads_the_committed_manifests(tmp_path):
    shards = tmp_path / ".ci" / "config" / "shards"
    shards.mkdir(parents=True)
    (shards / "quality-pytest.json").write_text(
        json.dumps(
            {
                "of": 2,
                "legs": [
                    {"index": 1, "ids": ["pytest:a.py"]},
                    {"index": 2, "ids": ["pytest:b.py"]},
                ],
            }
        )
    )
    (shards / "test-renet-go.json").write_text("{not json")
    assert br.unit_legs(tmp_path) == {
        "pytest:a.py": "quality-pytest leg 1/2",
        "pytest:b.py": "quality-pytest leg 2/2",
    }
    # The real manifests place every unit of the fixture's pytest and account lanes.
    real = br.unit_legs(paths.repo_root())
    assert len(real) > 500
    assert len(set(real.values())) >= 10


def test_unit_lane_maps_every_unit_id_family():
    assert br.unit_lane("pytest:a.py") == "quality-pytest"
    assert br.unit_lane("account-e2e:x.test.ts") == "test-account-e2e"
    assert br.unit_lane("e2e-workers:x.test.ts") == "test-e2e-workers"
    assert br.unit_lane("renet-integration:x.py") == "test-renet-integration"
    assert br.unit_lane("github.com/rediacc/renet/pkg/x") == "test-renet-go"
    assert br.unit_lane("tutorial:x") == "ops-tutorials"
    assert br.unit_lane("newlane:x") == "newlane"


def test_check_lane_durations_reports_a_missing_artifact_lane_as_a_finding(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed()))
    compute = _fake_compute(missing_artifact_lanes=["ops-tutorials"])
    assert br.check_lane_durations(path, limit=10, compute=compute) == 1


def test_check_lane_durations_checks_the_headroom_jobs_too(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(
        json.dumps(
            _committed(
                job_max_seconds={
                    "refreshed_at": "2026-01-01T00:00:00Z",
                    "jobs": {"Validate Promotion": {"observed_max_seconds": 300, "samples": 3}},
                }
            )
        )
    )
    over_budget = _fake_compute(
        job_max_seconds={"Validate Promotion": {"observed_max_seconds": 800, "samples": 3}}
    )
    assert br.check_lane_durations(path, limit=10, compute=over_budget) == 1


def test_check_lane_durations_never_writes_the_file(tmp_path):
    path = tmp_path / "lane-durations.json"
    original = json.dumps(_committed(jobs={"test-e2e-workers": 5.0}))
    path.write_text(original)
    br.check_lane_durations(path, limit=10, compute=_fake_compute(jobs={"test-e2e-workers": 5.0}))
    assert path.read_text() == original


def test_the_refresh_samples_completed_pr_runs_not_successful_ones(monkeypatch, tmp_path) -> None:
    """CONTROL (#32e66d3b): a run-level `success` filter found no PR run at all while check:ci-plan-implementation reds every run until spec W closes, so W could never close its own budget boxes. The PR sample is COMPLETED runs; jobs stay success-only."""
    seen: list[tuple[str, str]] = []

    def fake_fetch_runs(*args):
        # fetch_runs(repo, workflow, event, branch, status, limit)
        seen.append((args[2], args[4]))
        return []

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "lane_display_patterns", lambda *_a: {})
    monkeypatch.setattr(br, "collect_unit_durations", lambda *_a, **_k: ({}, []))
    br.compute_lane_durations(
        root=tmp_path, list_artifacts=lambda *_a: [], download=lambda *_a: b""
    )
    assert ("pull_request", "completed") in seen


def test_inverse_a_failed_job_in_a_completed_run_is_still_not_sampled() -> None:
    assert (
        br.job_wall_minutes(
            {
                "conclusion": "failure",
                "started_at": "2026-09-27T00:00:00Z",
                "completed_at": "2026-09-27T00:05:00Z",
            }
        )
        is None
    )


def test_every_read_asks_ghx_for_the_retrying_attempt_count(monkeypatch):
    """A single transient failure (2026-09-27: `stream error ... CANCEL` on one run's jobs) aborted a whole refresh; every read now asks ghx for GH_ATTEMPTS."""
    seen = []

    def fake_api_json(_path, **kw):
        seen.append(kw.get("attempts"))
        return {"workflow_runs": [], "jobs": [], "artifacts": []}

    monkeypatch.setattr(br.gh_retry, "api_json", fake_api_json)
    br.fetch_runs("o/r", "ci.yml", "pull_request", None, "completed", 1)
    br.fetch_jobs("o/r", 1)
    br.fetch_artifacts("o/r", 1)
    assert br.GH_ATTEMPTS > 1
    assert seen == [br.GH_ATTEMPTS] * (br.RUN_LIST_READS + 2)


class _Proc:
    def __init__(self, rc, out=b""):
        self.returncode, self.stdout, self.stderr = rc, out, b"gh: Server Error (HTTP 502)"


def test_artifact_download_retries_a_transient_failure(monkeypatch):
    calls = iter([_Proc(1), _Proc(0, b"ZIP")])
    monkeypatch.setattr(br.subprocess, "run", lambda *_a, **_k: next(calls))
    monkeypatch.setattr(br.time, "sleep", lambda _s: None)
    assert br.download_artifact_zip("o/r", 7) == b"ZIP"


def test_artifact_download_still_raises_after_the_last_attempt(monkeypatch):
    """Inverse control: the retry is bounded, and a persistent failure still surfaces as an error, never as empty bytes."""
    n = []

    def run(*_a, **_k):
        n.append(1)
        return _Proc(1)

    monkeypatch.setattr(br.subprocess, "run", run)
    monkeypatch.setattr(br.time, "sleep", lambda _s: None)
    with pytest.raises(br.ghx.GhBadOutputError):
        br.download_artifact_zip("o/r", 7)
    assert len(n) == br.GH_ATTEMPTS


# --------------------------------------------------------------------------- T3.1: fetch_jobs/fetch_artifacts pagination ---------------------------------------------------------------------------


def test_fetch_jobs_paginates_beyond_the_first_page(monkeypatch):
    """FIRES-if-unfixed: MEASURED live, run 36358238015 -- 158 jobs across Actions API pages; a single `per_page=100` call used to silently drop the last 58. Paged at _JOBS_PAGE_SIZE (50), since GitHub answers a 100-job page of a large run with HTTP 502."""
    size = br._JOBS_PAGE_SIZE
    assert size == 50, (
        "a 100-job page of a large run is answered HTTP 502 (runs 39188334570, 39177571049)"
    )
    ids = list(range(158))

    def fake_api_json(path, **_kw):
        assert "per_page=%d" % size in path
        page = int(path.rsplit("page=", 1)[1])
        chunk = ids[(page - 1) * size : page * size]
        if not chunk:
            raise AssertionError("unexpected page in %r" % path)
        return {"total_count": 158, "jobs": [{"id": i} for i in chunk]}

    monkeypatch.setattr(br.gh_retry, "api_json", fake_api_json)
    jobs = br.fetch_jobs("o/r", 1)
    assert [j["id"] for j in jobs] == list(range(158))


def test_fetch_jobs_stops_at_a_short_page_even_with_no_total_count(monkeypatch):
    """CONTROL: a page shorter than per_page ends the walk even when `total_count` is absent, rather than looping forever."""
    calls = []

    def fake_api_json(path, **_kw):
        calls.append(path)
        return {"jobs": [{"id": 1}, {"id": 2}]}

    monkeypatch.setattr(br.gh_retry, "api_json", fake_api_json)
    assert br.fetch_jobs("o/r", 1) == [{"id": 1}, {"id": 2}]
    assert len(calls) == 1


def test_fetch_jobs_stops_once_total_count_is_reached(monkeypatch):
    """CONTROL: a full page whose `total_count` is already satisfied does not fetch a third page it does not need."""
    calls = []

    def fake_api_json(path, **_kw):
        calls.append(path)
        page = int(path.rsplit("page=", 1)[1])
        if page == 1:
            size = br._JOBS_PAGE_SIZE
            return {"total_count": size, "jobs": [{"id": i} for i in range(size)]}
        raise AssertionError("should not fetch a second page once total_count is met")

    monkeypatch.setattr(br.gh_retry, "api_json", fake_api_json)
    jobs = br.fetch_jobs("o/r", 1)
    assert len(jobs) == br._JOBS_PAGE_SIZE
    assert len(calls) == 1


def test_fetch_artifacts_paginates_beyond_the_first_page(monkeypatch):
    """Same pagination fix as `fetch_jobs`, over `.../artifacts` (also `per_page=100` before this box)."""
    page1 = [{"id": i, "name": "a-%d" % i} for i in range(100)]
    page2 = [{"id": i, "name": "a-%d" % i} for i in range(100, 130)]

    def fake_api_json(path, **_kw):
        if path.endswith("&page=1"):
            return {"total_count": 130, "artifacts": page1}
        if path.endswith("&page=2"):
            return {"total_count": 130, "artifacts": page2}
        raise AssertionError("unexpected page in %r" % path)

    monkeypatch.setattr(br.gh_retry, "api_json", fake_api_json)
    artifacts = br.fetch_artifacts("o/r", 1)
    assert len(artifacts) == 130


def test_fetch_artifacts_stops_at_a_short_page(monkeypatch):
    def fake_api_json(_path, **_kw):
        return {"artifacts": [{"id": 1}]}

    monkeypatch.setattr(br.gh_retry, "api_json", fake_api_json)
    assert br.fetch_artifacts("o/r", 1) == [{"id": 1}]


# --------------------------------------------------------------------------- T3.1: fetch_runs sorting and sample staleness ---------------------------------------------------------------------------


def test_fetch_runs_sorts_by_created_at_descending_explicitly(monkeypatch):
    """FIRES-if-unfixed: MEASURED live, 2026-09-27 -- the identical query returned an out-of-order page (an August-dated run after September-dated ones), so slicing on the API's own order silently picked stale runs."""
    runs = [
        {"id": 1, "created_at": "2026-08-01T00:00:00Z"},
        {"id": 2, "created_at": "2026-09-20T00:00:00Z"},
        {"id": 3, "created_at": "2026-09-10T00:00:00Z"},
    ]
    monkeypatch.setattr(br.gh_retry, "api_json", lambda *_a, **_k: {"workflow_runs": runs})
    result = br.fetch_runs("o/r", "ci.yml", "pull_request", None, "completed", 2)
    assert [r["id"] for r in result] == [2, 3]


def test_fetch_runs_drops_a_fork_pull_request_run(monkeypatch):
    """FIRES-if-unfixed (reviews 68b5f243.1 and 4a060751.1): a fork's pull-request run is a run of this workflow, and its unit-duration artifacts are parsed as trusted XML, so only runs of this repository's own branches are sampled; a head repository that is null, nameless or named null (runs 4, 5, 6) is dropped like a fork. The limit is 7 so that every run reaches the filter rather than being cut by the count."""
    runs = [
        {"id": 1, "created_at": "2026-09-20T00:00:00Z", "head_repository": {"full_name": "o/r"}},
        {"id": 2, "created_at": "2026-09-21T00:00:00Z", "head_repository": {"full_name": "x/r"}},
        {"id": 3, "created_at": "2026-09-19T00:00:00Z"},
        {"id": 4, "created_at": "2026-09-18T00:00:00Z", "head_repository": None},
        {"id": 5, "created_at": "2026-09-17T00:00:00Z", "head_repository": {"id": 7}},
        {"id": 6, "created_at": "2026-09-16T00:00:00Z", "head_repository": {"full_name": None}},
    ]
    monkeypatch.setattr(br.gh_retry, "api_json", lambda *_a, **_k: {"workflow_runs": runs})
    result = br.fetch_runs("o/r", "ci.yml", "pull_request", None, "completed", 7)
    # A present head_repository that names no repository (5, 6) is dropped like a null one (4).
    assert [r["id"] for r in result] == [1, 3]


def test_stale_sample_findings_fires_past_14_days():
    now = br._iso_to_epoch("2026-09-28T00:00:00Z")
    runs = [{"id": 9, "created_at": "2026-09-10T00:00:00Z"}]
    findings = br.stale_sample_findings(runs, now=now)
    assert findings
    assert "18.0 day" in findings[0]
    assert "14-day" in findings[0]


def test_stale_sample_findings_silent_within_the_limit():
    now = br._iso_to_epoch("2026-09-28T00:00:00Z")
    runs = [{"id": 9, "created_at": "2026-09-20T00:00:00Z"}]
    assert br.stale_sample_findings(runs, now=now) == []


def test_stale_sample_findings_ignores_a_run_with_no_created_at():
    assert br.stale_sample_findings([{"id": 1}], now=0.0) == []


def test_fetch_runs_warns_loudly_on_a_stale_sample(monkeypatch, capsys):
    old_run = {"id": 9, "created_at": "2026-01-01T00:00:00Z"}
    monkeypatch.setattr(br.gh_retry, "api_json", lambda *_a, **_k: {"workflow_runs": [old_run]})
    br.fetch_runs("o/r", "ci.yml", "pull_request", None, "completed", 1)
    err = capsys.readouterr().err
    assert "over the 14-day sample limit" in err


def test_fetch_runs_silent_on_a_fresh_sample(monkeypatch, capsys):
    # The clock is pinned: on the real clock this fixed run passed 14 days on 2026-10-11 and the test went red by the calendar.
    fresh_run = {"id": 9, "created_at": "2026-09-27T00:00:00Z"}
    monkeypatch.setattr(br.gh_retry, "api_json", lambda *_a, **_k: {"workflow_runs": [fresh_run]})
    now = br._iso_to_epoch("2026-09-28T00:00:00Z")
    br.fetch_runs("o/r", "ci.yml", "pull_request", None, "completed", 1, now=now)
    assert capsys.readouterr().err == ""


def test_fetch_runs_query_bound_and_age_check_agree_at_the_edge(monkeypatch, capsys):
    """FIRES-if-unfixed, MEASURED 2026-10-07: the date-only bound `created=>=2026-09-23` admitted run 35836962509 (2026-09-23T08:24:43Z) and the age check then called it 14.1 days old, over the limit, so `--refresh` refused a run its own query fetched. The fake applies the query's own `created>=` bound the way the API does (a date compares by day, a timestamp exactly)."""
    edge = {"id": 1, "created_at": "2026-09-23T08:24:43Z"}
    inside = {"id": 2, "created_at": "2026-09-23T12:00:00Z"}

    def server(path, **_kw):
        bound = path.split("created=%3E%3D", 1)[1].split("&", 1)[0]
        keep = []
        for r in (edge, inside):
            created = str(r["created_at"])
            if (created[:10] if len(bound) == 10 else created) >= bound:
                keep.append(r)
        return {"workflow_runs": keep}

    monkeypatch.setattr(br.gh_retry, "api_json", server)
    now = br._iso_to_epoch("2026-10-07T10:50:00Z")
    result = br.fetch_runs(
        "o/r", "ops-housekeeping.yml", "schedule", "main", "completed", 10, now=now
    )
    assert [r["id"] for r in result] == [2]
    assert "sample limit" not in capsys.readouterr().err


# --------------------------------------------------------------------------- P2 sample: the date window, per-class branch scope, and the sampled-run record ---------------------------------------------------------------------------


def test_sample_window_param_bounds_the_query_to_the_age_limit():
    now = br._iso_to_epoch("2026-09-28T12:00:00Z")
    assert br.sample_window_param(now) == "created=%3E%3D2026-09-14T12:00:00Z"


def test_fetch_runs_puts_the_date_window_into_the_request(monkeypatch):
    """FIRES-if-unfixed: MEASURED 2026-09-28 -- `event=pull_request&status=completed` with no `created` bound answered ten August runs while that morning's PR runs existed; the same query with `created=>=` answered today's. Sorting a page that holds no fresh run cannot fix it, so the bound must be in the request."""
    seen: list[str] = []

    def fake_api_json(path, **_kw):
        seen.append(path)
        return {"workflow_runs": []}

    monkeypatch.setattr(br.gh_retry, "api_json", fake_api_json)
    now = br._iso_to_epoch("2026-09-28T12:00:00Z")
    br.fetch_runs("o/r", "ci.yml", "pull_request", "0923-1", "completed", 10, now=now)
    assert len(seen) == br.RUN_LIST_READS
    assert len(set(seen)) == 1
    assert "created=%3E%3D2026-09-14T12:00:00Z" in seen[0]
    assert "branch=0923-1" in seen[0]
    assert "status=completed" in seen[0]


def test_class_branch_filter_scopes_pr_full_to_a_pr_branch():
    """FIRES-if-unfixed: `--branch 0923-1` used to filter only `main-push`, so `pr-full` sampled every branch's runs and its table carried no E2E job of 0923-1."""
    assert br.class_branch_filter("pr-full", "0923-1") == "0923-1"
    assert br.class_branch_filter("main-push", "0923-1") == "0923-1"
    assert br.class_branch_filter("schedule", "0923-1") is None


def test_class_branch_filter_keeps_pr_full_repo_wide_on_the_default_branch():
    assert br.class_branch_filter("pr-full", br.DEFAULT_BRANCH) is None
    assert br.class_branch_filter("main-push", br.DEFAULT_BRANCH) == br.DEFAULT_BRANCH


def test_build_report_samples_pr_full_on_the_requested_branch(monkeypatch):
    calls: list[tuple[str, str | None]] = []

    def fake_fetch_runs(_repo, _wf, event, branch, _status, _limit, **_kw):
        calls.append((event, branch))
        return []

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "build_display_graph", lambda *_a: {})
    br.build_report("o/r", "ci.yml", "0923-1", 10, "completed")
    assert ("pull_request", "0923-1") in calls
    assert ("push", "0923-1") in calls
    assert ("schedule", None) in calls


def test_compute_lane_durations_samples_pr_runs_on_the_requested_branch(monkeypatch, tmp_path):
    """FIRES-if-unfixed: `--refresh --branch 0923-1` sampled PR runs with NO branch filter, and push runs on 0923-1, where `ci.yml` never runs on push."""
    calls: list[tuple[str, str | None]] = []

    def fake_fetch_runs(_repo, _wf, event, branch, _status, _limit, **_kw):
        calls.append((event, branch))
        return []

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "lane_display_patterns", lambda *_a: {})
    monkeypatch.setattr(br, "collect_unit_durations", lambda *_a, **_k: ({}, []))
    br.compute_lane_durations(
        "o/r",
        "ci.yml",
        "0923-1",
        10,
        root=tmp_path,
        list_artifacts=lambda *_a: [],
        download=lambda *_a: b"",
    )
    assert calls == [("pull_request", "0923-1"), ("push", br.DEFAULT_BRANCH)]


def test_fetch_runs_merges_reads_so_one_stale_page_cannot_hide_fresh_runs(monkeypatch, capsys):
    """FIRES-if-unfixed: one read of the run list answered six 2026-09-23/24 runs where every other read answered ten from 2026-09-28; sampled alone, that page hid every fresh run."""
    stale = {"workflow_runs": [{"id": 1, "created_at": "2026-09-23T09:45:26Z"}]}
    fresh = {
        "workflow_runs": [
            {"id": 3, "created_at": "2026-09-28T13:19:13Z"},
            {"id": 2, "created_at": "2026-09-28T12:12:45Z"},
        ]
    }
    pages = iter([stale, fresh, fresh])
    monkeypatch.setattr(br.gh_retry, "api_json", lambda *_a, **_k: next(pages))
    now = br._iso_to_epoch("2026-09-28T15:00:00Z")
    result = br.fetch_runs("o/r", "ci.yml", "pull_request", "0923-1", "completed", 2, now=now)
    assert [r["id"] for r in result] == [3, 2]
    assert "disagreed" in capsys.readouterr().err


def test_fetch_runs_is_silent_when_every_read_agrees(monkeypatch, capsys):
    """CONTROL: identical pages give the same sample and no disagreement warning."""
    page = {"workflow_runs": [{"id": 3, "created_at": "2026-09-28T13:19:13Z"}]}
    monkeypatch.setattr(br.gh_retry, "api_json", lambda *_a, **_k: page)
    now = br._iso_to_epoch("2026-09-28T15:00:00Z")
    result = br.fetch_runs("o/r", "ci.yml", "pull_request", "0923-1", "completed", 10, now=now)
    assert [r["id"] for r in result] == [3]
    assert "disagreed" not in capsys.readouterr().err


def test_refresh_names_the_runs_it_sampled(tmp_path, capsys):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed(jobs={"test-e2e-workers": 5.0})))

    def compute(*_a, **_k):
        computed = _fake_compute(jobs={"test-e2e-workers": 5.0})(*_a, **_k)
        computed["sampled_runs"] = [
            {"id": 36427771349, "created_at": "2026-09-28T13:19:13Z", "head_branch": "0923-1"}
        ]
        return computed

    br.refresh_lane_durations(path, limit=1, dry_run=True, compute=compute)
    assert "sampled run 36427771349 (2026-09-28T13:19:13Z, 0923-1" in capsys.readouterr().err


def test_compute_lane_durations_stays_repo_wide_on_the_default_branch(monkeypatch, tmp_path):
    """CONTROL: a refresh left at the default branch keeps sampling every branch's PR runs."""
    calls: list[tuple[str, str | None]] = []

    def fake_fetch_runs(_repo, _wf, event, branch, _status, _limit, **_kw):
        calls.append((event, branch))
        return []

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "lane_display_patterns", lambda *_a: {})
    monkeypatch.setattr(br, "collect_unit_durations", lambda *_a, **_k: ({}, []))
    br.compute_lane_durations(
        root=tmp_path, list_artifacts=lambda *_a: [], download=lambda *_a: b""
    )
    assert calls == [("pull_request", None), ("push", br.DEFAULT_BRANCH)]


def test_collect_class_records_which_runs_it_sampled(monkeypatch):
    """FIRES-if-unfixed: the JSON carried only a `runs_sampled` COUNT, so a report drawn from the wrong runs could not be told apart from a right one."""
    runs = [
        {
            "id": 36427771349,
            "created_at": "2026-09-28T13:19:13Z",
            "updated_at": "2026-09-28T14:02:51Z",
            "head_branch": "0923-1",
            "event": "pull_request",
            "conclusion": "failure",
            "run_attempt": 1,
            "other": "dropped",
        }
    ]
    job = {
        "name": "Tests + Infra / E2E Ceph",
        "conclusion": "success",
        "created_at": "2026-09-28T13:30:00Z",
        "started_at": "2026-09-28T13:34:44Z",
        "completed_at": "2026-09-28T13:46:17Z",
    }
    monkeypatch.setattr(br, "fetch_runs", lambda *_a, **_k: runs)
    monkeypatch.setattr(br, "fetch_jobs", lambda *_a: [job])
    data = br.collect_class("o/r", "ci.yml", "pull_request", "0923-1", "completed", 10)
    assert data["runs_sampled"] == 1
    assert data["branch_filter"] == "0923-1"
    assert data["runs"] == [{k: v for k, v in runs[0].items() if k != "other"}]
    assert data["jobs"]["Tests + Infra / E2E Ceph"]["max"] == 11.6


# --------------------------------------------------------------------------- T3.1: pytest/renet-integration classname keying (BLOCKER item 2) ---------------------------------------------------------------------------


def test_classname_to_module_relpath_keeps_the_leading_dot_of_a_dot_prefixed_testpath():
    """FIRES-if-unfixed: MEASURED live (run 36358238015) -- a blind `classname.replace(".", "/")` turns ".ci.rediacc_ci.tests.test_x" into "/ci/rediacc_ci/tests/test_x.py" (a leading SLASH), not the manifest's ".ci/rediacc_ci/tests/test_x.py" (a leading DOT)."""
    assert (
        br._classname_to_module_relpath(".ci.rediacc_ci.tests.test_housekeeping_cleanup_versions")
        == ".ci/rediacc_ci/tests/test_housekeeping_cleanup_versions.py"
    )


def test_classname_to_module_relpath_keeps_the_leading_dot_under_dot_claude_too():
    assert (
        br._classname_to_module_relpath(".claude.rediacc_hooks.tests.test_hooks_fixtures")
        == ".claude/rediacc_hooks/tests/test_hooks_fixtures.py"
    )


def test_classname_to_module_relpath_drops_a_trailing_pascalcase_class_segment():
    """FIRES-if-unfixed: MEASURED live (run 36332059919) -- every `private/renet/tests/integration` file wraps its tests in a `class TestXxx:`, so a blind replace produced "TestPortAutoSync.py" instead of the file the class lives in."""
    assert (
        br._classname_to_module_relpath("tests.integration.test_config_autosync.TestPortAutoSync")
        == "tests/integration/test_config_autosync.py"
    )


def test_classname_to_module_relpath_unchanged_with_no_class_segment():
    assert (
        br._classname_to_module_relpath("tests.integration.test_daemon_lifecycle")
        == "tests/integration/test_daemon_lifecycle.py"
    )


def test_parse_pytest_junit_unit_ms_falls_back_correctly_for_quality_pytest_real_shape():
    """The exact junit shape MEASURED live (run 36358238015, quality-pytest shard 3): no `file` attribute at all."""
    text = (
        "<testsuites><testsuite>"
        '<testcase classname=".ci.rediacc_ci.tests.test_housekeeping_cleanup_versions" '
        'name="test_both_subjects_exist@housekeeping-cleanup-versions" time="0.025" />'
        "</testsuite></testsuites>"
    )
    out = br.parse_pytest_junit_unit_ms(text, "quality-pytest")
    assert out == {
        "pytest:.ci/rediacc_ci/tests/test_housekeeping_cleanup_versions.py": pytest.approx(25.0)
    }


def test_parse_pytest_junit_unit_ms_falls_back_correctly_for_renet_integration_real_shape():
    """The exact junit shape MEASURED live (run 36332059919, test-renet-integration shard 1): a class-wrapped test, no `file` attribute."""
    text = (
        "<testsuites><testsuite>"
        '<testcase classname="tests.integration.test_config_autosync.TestPortAutoSync" '
        'name="test_default_port_when_no_env_file" time="120.131" />'
        "</testsuite></testsuites>"
    )
    out = br.parse_pytest_junit_unit_ms(text, "test-renet-integration")
    assert out == {"renet-integration:test_config_autosync.py": pytest.approx(120131.0)}


# --------------------------------------------------------------------------- CONTROL: real classname shapes land in the committed manifests ---------------------------------------------------------------------------


def test_quality_pytest_classname_ids_land_in_the_committed_manifest():
    """The BLOCKER this box closes, in its own words: "quality-pytest ... unit p90s are keyed by junit classname ... and match no committed manifest id". Drives the real parser over classnames MEASURED from a live artifact (run 36358238015) and checks the produced ids against the ACTUALLY COMMITTED shard manifest, not a copy of it."""
    root = paths.repo_root()
    manifest = json.loads((root / ".ci/config/shards/quality-pytest.json").read_text())
    manifest_ids = {i for leg in manifest["legs"] for i in leg["ids"]}
    real_classnames = [
        ".ci.rediacc_ci.tests.test_housekeeping_cleanup_versions",
        ".ci.rediacc_ci.tests.test_release_assert_artifact_version",
        ".claude.rediacc_hooks.tests.test_hooks_fixtures",
        ".claude.rediacc_hooks.tests.test_guards_differential",
    ]
    text = (
        "<testsuites><testsuite>"
        + "".join('<testcase classname="%s" name="t" time="1.0" />' % c for c in real_classnames)
        + "</testsuite></testsuites>"
    )
    ids = br.parse_pytest_junit_unit_ms(text, "quality-pytest")
    assert len(ids) == len(real_classnames)
    for unit_id in ids:
        assert unit_id in manifest_ids, "%s not in the committed manifest" % unit_id


def test_renet_integration_classname_ids_land_in_the_committed_manifest():
    """Same control, other lane: classnames MEASURED from run 36332059919's test-renet-integration shard 1."""
    root = paths.repo_root()
    manifest = json.loads((root / ".ci/config/shards/test-renet-integration.json").read_text())
    manifest_ids = {i for leg in manifest["legs"] for i in leg["ids"]}
    real_classnames = [
        "tests.integration.test_config_autosync.TestPortAutoSync",
        "tests.integration.test_config_autosync.TestDomainAutoSync",
        "tests.integration.test_daemon_proxy_sync.TestDaemonProxyCoordination",
    ]
    text = (
        "<testsuites><testsuite>"
        + "".join('<testcase classname="%s" name="t" time="1.0" />' % c for c in real_classnames)
        + "</testsuite></testsuites>"
    )
    ids = br.parse_pytest_junit_unit_ms(text, "test-renet-integration")
    # TestPortAutoSync/TestDomainAutoSync share test_config_autosync.py; TestDaemonProxyCoordination is a second file.
    assert len(ids) == 2
    for unit_id in ids:
        assert unit_id in manifest_ids, "%s not in the committed manifest" % unit_id


# --------------------------------------------------------------------------- T3.1: e2e-workers describe-block buckets (BLOCKER item 5, #partN) ---------------------------------------------------------------------------


def test_e2e_shard_bucket_titles_reads_the_runners_python_table():
    """Rule T. The table the report buckets by is `rediacc_ci.testrun.e2e.SHARD_GREP_BUCKETS`, the one the E2E runner builds a bucketed leg's `--grep` from. The report used to parse the retired `run-e2e.sh`'s bash `declare -A` text, so once that script was gone it returned an empty map with no error and every spec silently fell back to whole-file grouping."""
    titles = br._e2e_shard_bucket_titles()
    assert titles["PostgreSQL Data Persistence @bridge @integration"] == "part1"
    assert titles["Repository Fork Data Inheritance @bridge @integration"] == "part1"
    assert titles["Large Data Volume Fork @bridge @integration"] == "part3"
    expected = {
        title: bucket
        for bucket, pattern in e2e_run.SHARD_GREP_BUCKETS.items()
        for title in pattern.split("|")
        if title
    }
    assert titles == expected


def test_e2e_shard_bucket_titles_needs_no_bash_script():
    """The retired bash runner is not an input any more: the answer is the same whether or not a `run-e2e.sh` exists under any root."""
    assert not (paths.repo_root() / ".ci" / "scripts" / "test" / "run-e2e.sh").exists()
    assert br._e2e_shard_bucket_titles()


def _pw_describe_suite(file, describe_title, duration):
    return {
        "title": describe_title,
        "specs": [{"file": file, "tests": [{"results": [{"duration": duration}]}]}],
    }


def test_parse_playwright_unit_ms_buckets_a_describe_block_into_its_partn_id():
    """FIRES-if-unfixed: the shard manifest's own three `13-postgres-fork-isolation.test.ts#partN` units have no sample at all. MEASURED live shape (run 36358238015): the Playwright JSON nests one suite per describe directly under the file-level suite."""
    bucket_titles = {"PostgreSQL Data Persistence @bridge @integration": "part1"}
    file = "13-postgres-fork-isolation.test.ts"
    text = json.dumps(
        {
            "suites": [
                {
                    "title": file,
                    "file": file,
                    "suites": [
                        _pw_describe_suite(
                            file, "PostgreSQL Data Persistence @bridge @integration", 5000
                        )
                    ],
                }
            ]
        }
    )
    out = br.parse_playwright_unit_ms(text, "test-e2e-workers", bucket_titles=bucket_titles)
    assert out == {"e2e-workers:13-postgres-fork-isolation.test.ts#part1": 5000.0}


def test_parse_playwright_unit_ms_sums_two_describes_sharing_one_bucket():
    bucket_titles = {
        "PostgreSQL Data Persistence @bridge @integration": "part1",
        "Repository Fork Data Inheritance @bridge @integration": "part1",
    }
    file = "13-postgres-fork-isolation.test.ts"
    text = json.dumps(
        {
            "suites": [
                {
                    "title": file,
                    "file": file,
                    "suites": [
                        _pw_describe_suite(
                            file, "PostgreSQL Data Persistence @bridge @integration", 1000
                        ),
                        _pw_describe_suite(
                            file, "Repository Fork Data Inheritance @bridge @integration", 2000
                        ),
                    ],
                }
            ]
        }
    )
    out = br.parse_playwright_unit_ms(text, "test-e2e-workers", bucket_titles=bucket_titles)
    assert out == {"e2e-workers:13-postgres-fork-isolation.test.ts#part1": 3000.0}


def test_parse_playwright_unit_ms_leaves_an_unbucketed_file_whole():
    """CONTROL: a file whose describe titles are not in bucket_titles keeps the pre-existing whole-file grouping."""
    bucket_titles = {"PostgreSQL Data Persistence @bridge @integration": "part1"}
    file = "01-system-checks.test.ts"
    text = json.dumps(
        {
            "suites": [
                {
                    "title": file,
                    "file": file,
                    "suites": [_pw_describe_suite(file, "System Functions @bridge @smoke", 743)],
                }
            ]
        }
    )
    out = br.parse_playwright_unit_ms(text, "test-e2e-workers", bucket_titles=bucket_titles)
    assert out == {"e2e-workers:01-system-checks.test.ts": 743.0}


def test_parse_playwright_unit_ms_with_no_bucket_titles_is_unchanged():
    """INVERSE control: the default (no bucket_titles) behaves exactly as before this box -- whole-file grouping, no '#'."""
    text = json.dumps(
        {
            "suites": [
                {"specs": [{"file": "a.spec.ts", "tests": [{"results": [{"duration": 1000}]}]}]}
            ]
        }
    )
    assert br.parse_playwright_unit_ms(text, "test-e2e-workers") == {
        "e2e-workers:a.spec.ts": 1000.0
    }


def test_e2e_workers_bucket_ids_land_in_the_committed_manifest():
    """The BLOCKER's other named gap: the three `#partN` units have no sample. Reads the REAL `SHARD_GREP_BUCKETS` table of `rediacc_ci.testrun.e2e` and the REAL committed `test-e2e-workers.json` manifest (both via `paths.repo_root()`, no fixture copy) and checks the produced ids against it."""
    root = paths.repo_root()
    bucket_titles = br._e2e_shard_bucket_titles()
    assert bucket_titles, "testrun.e2e.SHARD_GREP_BUCKETS is empty"
    manifest = json.loads((root / ".ci/config/shards/test-e2e-workers.json").read_text())
    manifest_ids = {i for leg in manifest["legs"] for i in leg["ids"]}
    file = "13-postgres-fork-isolation.test.ts"
    text = json.dumps(
        {
            "suites": [
                {
                    "title": file,
                    "file": file,
                    "suites": [_pw_describe_suite(file, title, 1000) for title in bucket_titles],
                }
            ]
        }
    )
    ids = br.parse_playwright_unit_ms(text, "test-e2e-workers", bucket_titles=bucket_titles)
    bucketed = {i for i in ids if "#" in i}
    assert bucketed == {
        "e2e-workers:13-postgres-fork-isolation.test.ts#part1",
        "e2e-workers:13-postgres-fork-isolation.test.ts#part2",
        "e2e-workers:13-postgres-fork-isolation.test.ts#part3",
    }
    for unit_id in bucketed:
        assert unit_id in manifest_ids, "%s not in the committed manifest" % unit_id


# --------------------------------------------------------------------------- T3.1: job_p90_minutes (check 2's whole-job p90, BLOCKER item 3) ---------------------------------------------------------------------------


def test_compute_lane_durations_reports_job_p90_minutes_by_display_name(tmp_path, monkeypatch):
    """FIRES-if-unfixed: `check-lane-budget.ts`'s own BLOCKER -- "no whole-job p90 exists for check 2 over the 63 non-lane jobs"."""
    root = _write_fixture_workflows(tmp_path)

    def fake_fetch_runs(_repo, _workflow, event, _branch, _status, _limit):
        return [{"id": 1, "created_at": "2026-09-27T00:00:00Z"}] if event == "pull_request" else []

    def fake_fetch_jobs(_repo, _run_id):
        return [
            {
                "name": "Tests + Infra / E2E K8s Ceph",
                "conclusion": "success",
                "started_at": "2026-09-27T00:00:00Z",
                "completed_at": "2026-09-27T00:14:00Z",
            }
        ]

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "fetch_jobs", fake_fetch_jobs)
    computed = br.compute_lane_durations(
        root=root, list_artifacts=lambda *_a: [], download=lambda *_a: b""
    )
    assert computed["job_p90_minutes"] == {"Tests + Infra / E2E K8s Ceph": pytest.approx(14.0)}


def test_compute_lane_durations_cancels_unstarted_job_fetches_on_a_gh_error(tmp_path, monkeypatch):
    """A listing that raises GhError reaches the caller without the runs not yet started being fetched."""
    root = _write_fixture_workflows(tmp_path)
    monkeypatch.setattr(br, "JOB_FETCH_WORKERS", 1)
    runs = [{"id": i, "created_at": "2026-09-27T00:00:00Z"} for i in range(1, 9)]
    started: list[int] = []

    def fake_fetch_runs(_repo, _workflow, event, _branch, _status, _limit):
        return runs if event == "pull_request" else []

    def fake_fetch_jobs(_repo, run_id):
        started.append(run_id)
        if run_id == 1:
            raise br.ghx.GhBadOutputError([], 1, "boom", br.ghx.FAILURE_FAILED)
        return []

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "fetch_jobs", fake_fetch_jobs)
    with pytest.raises(br.ghx.GhError):
        br.compute_lane_durations(
            root=root, list_artifacts=lambda *_a: [], download=lambda *_a: b""
        )
    assert len(started) < len(runs), started


def test_check_compute_reads_no_variant_logs_and_refresh_still_does(tmp_path, monkeypatch):
    """FIRES-if-unfixed: `--check` read ~270 job logs it never uses and ran past the 480 s freshness budget on a cold cache (run 40293968889)."""
    root = _write_fixture_workflows(tmp_path)
    seen: list[bool] = []

    def fake_collect(*_a, **_k):
        seen.append(True)
        return {}, {}

    def fake_fetch_runs(_repo, _workflow, event, _branch, _status, _limit):
        return [{"id": 1, "created_at": "2026-09-27T00:00:00Z"}] if event == "pull_request" else []

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "fetch_jobs", lambda _repo, _run_id: [])
    monkeypatch.setattr(br, "collect_variant_costs", fake_collect)
    kwargs = {"root": root, "list_artifacts": lambda *_a: [], "download": lambda *_a: b""}
    br.compute_for_check(**kwargs)
    assert seen == []
    br.compute_lane_durations(**kwargs)
    assert seen == [True]


def test_compute_lane_durations_job_p90_minutes_is_success_only(tmp_path, monkeypatch):
    root = _write_fixture_workflows(tmp_path)

    def fake_fetch_runs(_repo, _workflow, event, _branch, _status, _limit):
        return [{"id": 1, "created_at": "2026-09-27T00:00:00Z"}] if event == "pull_request" else []

    def fake_fetch_jobs(_repo, _run_id):
        return [
            {
                "name": "flaky job",
                "conclusion": "failure",
                "started_at": "2026-09-27T00:00:00Z",
                "completed_at": "2026-09-27T00:30:00Z",
            }
        ]

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "fetch_jobs", fake_fetch_jobs)
    computed = br.compute_lane_durations(
        root=root, list_artifacts=lambda *_a: [], download=lambda *_a: b""
    )
    assert computed["job_p90_minutes"] == {}


def test_refresh_lane_durations_writes_job_p90_minutes(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20, "jobs": {}, "units": {}}))
    compute = _fake_compute(job_p90_minutes={"Tests + Infra / E2E K8s Ceph": 14.0})
    rc = br.refresh_lane_durations(path, limit=10, compute=compute)
    assert rc == 0
    data = json.loads(path.read_text())
    assert data["job_p90_minutes"] == {"Tests + Infra / E2E K8s Ceph": 14.0}


def test_refresh_lane_durations_merges_job_p90_minutes_with_existing(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(
        json.dumps(
            {
                "refreshed_at": "2026-01-01T00:00:00Z",
                "concurrency": 20,
                "jobs": {},
                "units": {},
                "job_p90_minutes": {"Quality / Content": 3.0},
            }
        )
    )
    compute = _fake_compute(job_p90_minutes={"Tests + Infra / E2E K8s Ceph": 14.0})
    rc = br.refresh_lane_durations(path, limit=10, compute=compute)
    assert rc == 0
    data = json.loads(path.read_text())
    assert data["job_p90_minutes"] == {
        "Quality / Content": 3.0,
        "Tests + Infra / E2E K8s Ceph": 14.0,
    }


def _one_run_night(**overrides):
    """The 2026-11-07 shape: a 14-day window holding one pull_request run (41769535457), measured against the table the 11-03 refresh wrote. Every entry the fake measures has one run of evidence unless `measured_runs` says otherwise."""
    measured = {
        "jobs": {"test-e2e-workers": 2.2},
        "job_p90_minutes": {
            "Quality / Branch": 3.5,
            "Build (Renet) / Renet (Full)": 6.2,
            "Brand New Job": 1.0,
        },
        "gate_step_p90_seconds": {"check:ci-plan-live-proof": 3.0, "check:ci-max-lines": 5.0},
    }
    runs = {section: dict.fromkeys(values, 1) for section, values in measured.items()}
    return _fake_compute(
        **measured,
        measured_runs=overrides.pop("measured_runs", runs),
        sampled_runs=[{"id": 41769535457, "updated_at": "2026-11-04T05:05:10Z"}],
        **overrides,
    )


def _the_11_03_table():
    return {
        "refreshed_at": "2026-11-03T10:13:26Z",
        "concurrency": 20,
        "jobs": {"test-e2e-workers": 3.1},
        "units": {},
        "job_p90_minutes": {"Quality / Branch": 10.3, "Build (Renet) / Renet (Full)": 7.0},
        "job_p90_plans": {"Quality / Branch": ["aaaaaaaaaaaaaaaa"]},
        "gate_step_p90_seconds": {"check:ci-plan-live-proof": 69.3, "check:ci-max-lines": 5.3},
    }


def test_a_one_run_refresh_keeps_every_committed_job_and_gate_step_and_names_them(tmp_path, capsys):
    """One run is one runner: a refresh on it moves no `jobs`, `job_p90_minutes` or `gate_step_p90_seconds` entry the table already holds, either direction (69.3 s -> 3.0 s down, 7.0 m -> 6.2 m down, the fixed cost up), writes a name new to the table, keeps a kept name's plan entry, and says how many runs it read rather than the limit."""
    path = _fixture_tree(tmp_path, {})
    path.write_text(json.dumps(_the_11_03_table()))
    assert br.refresh_lane_durations(path, limit=10, compute=_one_run_night()) == 0
    data = json.loads(path.read_text())
    assert data["jobs"] == {"test-e2e-workers": 3.1}
    assert data["job_p90_minutes"] == {
        "Quality / Branch": 10.3,
        "Build (Renet) / Renet (Full)": 7.0,
        "Brand New Job": 1.0,  # new to the table: written from one run
    }
    assert data["job_p90_plans"] == {"Quality / Branch": ["aaaaaaaaaaaaaaaa"]}
    steps = data["gate_step_p90_seconds"]
    assert steps.get("check:ci-plan-live-proof") == 69.3
    assert steps.get("check:ci-max-lines") == 5.3
    captured = capsys.readouterr()
    assert "refreshed from 1 sampled run(s)" in captured.out
    assert "10 sampled run(s)" not in captured.out
    assert (
        "2 job_p90_minutes entr(ies) measured by fewer than %d sampled run(s) KEEP"
        % br.MIN_VARIANT_RUNS
        in captured.err
    )
    assert "2 gate_step_p90_seconds entr(ies)" in captured.err
    assert "1 jobs entr(ies)" in captured.err


def test_a_refresh_on_enough_runs_rewrites_the_same_entries(tmp_path):
    """CONTROL: the identical measurement with enough runs behind every entry moves them all (two for `jobs` and gate steps, `MIN_VARIANT_RUNS` for `job_p90_minutes`), so the keep rule is the evidence count and nothing else."""
    path = _fixture_tree(tmp_path, {})
    path.write_text(json.dumps(_the_11_03_table()))
    floor = br.MIN_VARIANT_RUNS
    two = {
        "jobs": {"test-e2e-workers": 2},
        "job_p90_minutes": {"Quality / Branch": floor, "Build (Renet) / Renet (Full)": floor},
        "gate_step_p90_seconds": {"check:ci-plan-live-proof": 2, "check:ci-max-lines": 2},
    }
    assert br.refresh_lane_durations(path, limit=10, compute=_one_run_night(measured_runs=two)) == 0
    data = json.loads(path.read_text())
    assert data["jobs"] == {"test-e2e-workers": 2.2}
    assert data["job_p90_minutes"]["Quality / Branch"] == 3.5
    assert data["job_p90_minutes"]["Build (Renet) / Renet (Full)"] == 6.2
    assert "Quality / Branch" not in data.get("job_p90_plans", {}), (
        "a re-measured name drops its old plan"
    )
    steps = data["gate_step_p90_seconds"]
    assert steps.get("check:ci-plan-live-proof") == 3.0
    assert steps.get("check:ci-max-lines") == 5.0


def test_a_job_p90_priced_below_the_sample_floor_keeps_its_committed_value(tmp_path, capsys):
    """2026-11-14: a committed job p90 moves only on `MIN_VARIANT_RUNS` runs, so one run short of it cannot reprice a leg (with two runs there is no majority for the outlier rule to judge against); `jobs` and gate steps still move on `MIN_DRIFT_RUNS` (the CONTROL that the stricter rule is scoped)."""
    path = _fixture_tree(tmp_path, {})
    path.write_text(json.dumps(_the_11_03_table()))
    short = br.MIN_VARIANT_RUNS - 1
    runs = {
        "jobs": {"test-e2e-workers": br.MIN_DRIFT_RUNS},
        "job_p90_minutes": {"Quality / Branch": short, "Build (Renet) / Renet (Full)": short},
        "gate_step_p90_seconds": {"check:ci-plan-live-proof": 2, "check:ci-max-lines": 2},
    }
    assert br.MIN_DRIFT_RUNS == 2 < br.MIN_VARIANT_RUNS
    assert (
        br.refresh_lane_durations(path, limit=10, compute=_one_run_night(measured_runs=runs)) == 0
    )
    data = json.loads(path.read_text())
    assert data["job_p90_minutes"]["Quality / Branch"] == 10.3
    assert data["job_p90_minutes"]["Build (Renet) / Renet (Full)"] == 7.0
    assert data["jobs"] == {"test-e2e-workers": 2.2}
    assert data["gate_step_p90_seconds"].get("check:ci-plan-live-proof") == 3.0
    assert (
        "job_p90_minutes entr(ies) measured by fewer than 3 sampled run(s) KEEP"
        in capsys.readouterr().err
    )


def test_refreshed_on_evidence_counts_absent_evidence_as_none():
    assert br.refreshed_on_evidence({"a": 1.0}, {"a": 2.0, "b": 3.0}, {}) == (
        {"a": 1.0, "b": 3.0},
        ["a"],
    )
    assert br.refreshed_on_evidence({"a": 1.0}, {"a": 2.0}, {"a": br.MIN_DRIFT_RUNS}) == (
        {"a": 2.0},
        [],
    )


def test_a_check_judges_a_job_fixed_cost_drift_from_two_runs_not_one(tmp_path, capsys):
    """The check holds a job to the refresh's evidence: a one-run 29% move is counted thin and printed, never a finding, and the same move on two runs is (the CONTROL). A check after a one-run refresh is therefore green on that sample."""
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed(jobs={"test-e2e-workers": 3.1})))
    thin = _fake_compute(
        jobs={"test-e2e-workers": 2.2}, measured_runs={"jobs": {"test-e2e-workers": 1}}
    )
    assert br.check_lane_durations(path, limit=10, compute=thin) == 0
    assert "1 job lane(s) measured: 0 judged for drift, 1 thin" in capsys.readouterr().out
    two = _fake_compute(
        jobs={"test-e2e-workers": 2.2}, measured_runs={"jobs": {"test-e2e-workers": 2}}
    )
    assert br.check_lane_durations(path, limit=10, compute=two) == 1
    # And the ceiling is not an evidence question: a one-run leg over 12 minutes is still red.
    over = _fake_compute(
        jobs={"test-e2e-workers": 12.5}, measured_runs={"jobs": {"test-e2e-workers": 1}}
    )
    assert br.check_lane_durations(path, limit=10, compute=over) == 1


def test_gate_step_seconds_counts_the_runs_behind_each_step(tmp_path, monkeypatch):
    monkeypatch.setattr(
        br, "_exclusive_ci_steps", lambda _root: {"g": ("quality-branch", "Plan live proof")}
    )
    pattern = re.compile(r"^Quality / Branch$")

    def run(seconds):
        return [
            {
                "name": "Quality / Branch",
                "conclusion": "success",
                "steps": [
                    {
                        "name": "Plan live proof",
                        "conclusion": "success",
                        "started_at": "2026-11-04T03:55:00Z",
                        "completed_at": "2026-11-04T03:55:%02dZ" % seconds,
                    }
                ],
            }
        ]

    runs: dict[str, int] = {}
    assert br.gate_step_seconds(tmp_path, {"quality-branch": pattern}, [run(3)], runs) == {"g": 3.0}
    assert runs == {"g": 1}
    runs.clear()
    br.gate_step_seconds(tmp_path, {"quality-branch": pattern}, [run(3), run(40), []], runs)
    assert runs == {"g": 2}


def test_refresh_lane_durations_still_refuses_when_only_job_p90_minutes_would_be_empty(tmp_path):
    """CONTROL: `job_p90_minutes` joins the "nothing measured" refusal set -- an empty result across all four sections still refuses to stamp `refreshed_at`."""
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20, "jobs": {}, "units": {}}))
    rc = br.refresh_lane_durations(path, limit=10, compute=_fake_compute())
    assert rc == 1
    assert json.loads(path.read_text())["refreshed_at"] is None


def test_prune_units_to_manifests_drops_ids_no_manifest_names(tmp_path):
    """A merged-in id its lane's manifest no longer names is dropped; a named one, and one from a lane with no manifest, are kept."""
    shards = tmp_path / ".ci" / "config" / "shards"
    shards.mkdir(parents=True)
    (shards / "quality-pytest.json").write_text(
        json.dumps(
            {"lane": "quality-pytest", "of": 1, "legs": [{"index": 1, "ids": ["pytest:.ci/a.py"]}]}
        )
    )
    (shards / "test-renet-go.json").write_text(
        json.dumps(
            {"lane": "test-renet-go", "of": 1, "legs": [{"index": 1, "ids": ["example.com/p"]}]}
        )
    )
    units = {
        "pytest:.ci/a.py": 1,
        "pytest:/ci/a.py": 2,
        "example.com/p": 3,
        "example.com/gone": 4,
        "tutorial:x": 5,
    }
    assert br.prune_units_to_manifests(units, tmp_path) == {
        "pytest:.ci/a.py": 1,
        "example.com/p": 3,
        "tutorial:x": 5,
    }


def test_prune_units_to_manifests_keeps_everything_without_manifests(tmp_path):
    """Inverse control: with no manifests on disk nothing can be judged stale, so nothing is dropped."""
    units = {"pytest:/ci/a.py": 2, "example.com/gone": 4}
    assert br.prune_units_to_manifests(units, tmp_path) == units


# --------------------------------------------------------------------------- gate_step_p90_seconds (CI-representative tier timing) ---------------------------------------------------------------------------


def _write_gates_lock(root, gates):
    lock_dir = root / "scripts" / "ci-runner"
    lock_dir.mkdir(parents=True, exist_ok=True)
    (lock_dir / "gates.lock.json").write_text(json.dumps(gates), encoding="utf-8")
    return root


def test_load_gate_ci_steps_reads_only_kind_step_gates(tmp_path):
    _write_gates_lock(
        tmp_path,
        [
            {
                "id": "check:a",
                "ci": {"kind": "step", "job": "quality-code", "step": "Lint"},
            },
            {"id": "check:b", "ci": {"kind": "local-only"}},
            {"id": "check:c", "ci": {"kind": "test"}},
            {"id": "check:d"},
        ],
    )
    assert br.load_gate_ci_steps(tmp_path) == {"check:a": ("quality-code", "Lint")}


def test_load_gate_ci_steps_missing_or_malformed_lock_is_empty(tmp_path):
    assert br.load_gate_ci_steps(tmp_path) == {}
    (tmp_path / "scripts" / "ci-runner").mkdir(parents=True)
    (tmp_path / "scripts" / "ci-runner" / "gates.lock.json").write_text("not json")
    assert br.load_gate_ci_steps(tmp_path) == {}


def test_exclusive_ci_steps_drops_a_pair_shared_by_two_gates(tmp_path):
    """FIRES-if-unfixed: MEASURED 2026-09-28, `ci-quality.yml`'s former `i18n` step chained 27 gates into one npm aggregate and measured 36.1s in CI while five of those ids' own standalone local costs were 2-9s each -- attributing the whole step to each id would wrongly tell every fast one to mark `slow: true`."""
    _write_gates_lock(
        tmp_path,
        [
            {"id": "check:shared-a", "ci": {"kind": "step", "job": "quality-i18n", "step": "i18n"}},
            {"id": "check:shared-b", "ci": {"kind": "step", "job": "quality-i18n", "step": "i18n"}},
            {"id": "check:solo", "ci": {"kind": "step", "job": "quality-code", "step": "Lint"}},
        ],
    )
    assert br._exclusive_ci_steps(tmp_path) == {"check:solo": ("quality-code", "Lint")}


def test_exclusive_ci_steps_control_a_pair_occupied_by_one_gate_is_kept(tmp_path):
    _write_gates_lock(
        tmp_path,
        [{"id": "check:solo", "ci": {"kind": "step", "job": "quality-code", "step": "Lint"}}],
    )
    assert br._exclusive_ci_steps(tmp_path) == {"check:solo": ("quality-code", "Lint")}


def _step_job(name, steps):
    return {"name": name, "conclusion": "success", "steps": steps}


def test_gate_step_seconds_measures_success_only_step_wall_time(tmp_path):
    _write_gates_lock(
        tmp_path,
        [{"id": "check:a", "ci": {"kind": "step", "job": "quality-code", "step": "Lint"}}],
    )
    patterns = {"quality-code": br._display_name_pattern("Quality / Code", False)}
    jobs_by_run = [
        [
            _step_job(
                "Quality / Code",
                [
                    {
                        "name": "Lint",
                        "conclusion": "success",
                        "started_at": "2026-09-27T00:00:00Z",
                        "completed_at": "2026-09-27T00:00:10Z",
                    }
                ],
            )
        ]
    ]
    assert br.gate_step_seconds(tmp_path, patterns, jobs_by_run) == {"check:a": pytest.approx(10.0)}


def test_gate_step_seconds_skips_a_job_with_no_display_pattern(tmp_path):
    """A gate whose ci.job names a lane with no pattern yet (not split out of its reusable workflow) contributes no entry, never a guess."""
    _write_gates_lock(
        tmp_path,
        [{"id": "check:a", "ci": {"kind": "step", "job": "quality-code", "step": "Lint"}}],
    )
    jobs_by_run = [
        [
            _step_job(
                "Quality / Code",
                [
                    {
                        "name": "Lint",
                        "conclusion": "success",
                        "started_at": "2026-09-27T00:00:00Z",
                        "completed_at": "2026-09-27T00:00:10Z",
                    }
                ],
            )
        ]
    ]
    assert br.gate_step_seconds(tmp_path, {}, jobs_by_run) == {}


def test_gate_step_seconds_skips_a_non_success_step_and_a_non_success_job(tmp_path):
    _write_gates_lock(
        tmp_path,
        [{"id": "check:a", "ci": {"kind": "step", "job": "quality-code", "step": "Lint"}}],
    )
    patterns = {"quality-code": br._display_name_pattern("Quality / Code", False)}
    step_failed_job = _step_job(
        "Quality / Code",
        [
            {
                "name": "Lint",
                "conclusion": "failure",
                "started_at": "2026-09-27T00:00:00Z",
                "completed_at": "2026-09-27T00:00:10Z",
            }
        ],
    )
    job_failed = {
        "name": "Quality / Code",
        "conclusion": "failure",
        "steps": [
            {
                "name": "Lint",
                "conclusion": "success",
                "started_at": "2026-09-27T00:00:00Z",
                "completed_at": "2026-09-27T00:00:10Z",
            }
        ],
    }
    assert br.gate_step_seconds(tmp_path, patterns, [[step_failed_job]]) == {}
    assert br.gate_step_seconds(tmp_path, patterns, [[job_failed]]) == {}


def test_gate_step_seconds_never_attributes_a_shared_step_to_either_gate_sharing_it(tmp_path):
    """The end-to-end shape of the composite-step bug: two gates declared against the SAME (job, step) both get excluded, even though the step ran and would otherwise measure cleanly."""
    _write_gates_lock(
        tmp_path,
        [
            {"id": "check:shared-a", "ci": {"kind": "step", "job": "quality-i18n", "step": "i18n"}},
            {"id": "check:shared-b", "ci": {"kind": "step", "job": "quality-i18n", "step": "i18n"}},
        ],
    )
    patterns = {"quality-i18n": br._display_name_pattern("Quality / i18n", False)}
    jobs_by_run = [
        [
            _step_job(
                "Quality / i18n",
                [
                    {
                        "name": "i18n",
                        "conclusion": "success",
                        "started_at": "2026-09-27T00:00:00Z",
                        "completed_at": "2026-09-27T00:00:36Z",
                    }
                ],
            )
        ]
    ]
    assert br.gate_step_seconds(tmp_path, patterns, jobs_by_run) == {}


def test_prune_gate_steps_to_lock_drops_ids_no_longer_in_the_lock(tmp_path):
    _write_gates_lock(
        tmp_path,
        [{"id": "check:kept", "ci": {"kind": "step", "job": "quality-code", "step": "Lint"}}],
    )
    gate_steps = {"check:kept": 5.0, "check:retired": 9.0}
    assert br.prune_gate_steps_to_lock(gate_steps, tmp_path) == {"check:kept": 5.0}


def test_prune_gate_steps_to_lock_drops_an_id_whose_step_became_shared(tmp_path):
    """A stale entry for an id whose (job, step) now has a second occupant is pruned too -- not just an id the lock dropped outright -- so a composite-step mis-attribution from a stale write does not linger forever."""
    _write_gates_lock(
        tmp_path,
        [
            {
                "id": "check:now-shared",
                "ci": {"kind": "step", "job": "quality-i18n", "step": "i18n"},
            },
            {
                "id": "check:new-sibling",
                "ci": {"kind": "step", "job": "quality-i18n", "step": "i18n"},
            },
        ],
    )
    assert br.prune_gate_steps_to_lock({"check:now-shared": 36.1}, tmp_path) == {}


def test_prune_gate_steps_to_lock_drops_an_id_whose_gate_kind_changed(tmp_path):
    """A gate still in the lock but no longer `kind: step` (moved local-only or test) is dropped too -- not just an id removed outright."""
    _write_gates_lock(
        tmp_path,
        [{"id": "check:moved", "ci": {"kind": "local-only"}}],
    )
    assert br.prune_gate_steps_to_lock({"check:moved": 5.0}, tmp_path) == {}


def _lane_durations_path(root):
    """`refresh_lane_durations` derives the repo root for pruning as `path.parent.parent.parent`, matching the real `.ci/config/lane-durations.json` -> repo-root nesting; a fixture that wants pruning against a real `root` must nest its lane-durations.json the same three levels down."""
    config_dir = root / ".ci" / "config"
    config_dir.mkdir(parents=True, exist_ok=True)
    return config_dir / "lane-durations.json"


def test_refresh_lane_durations_writes_gate_step_p90_seconds(tmp_path):
    path = _lane_durations_path(tmp_path)
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20, "jobs": {}, "units": {}}))
    _write_gates_lock(
        tmp_path,
        [
            {
                "id": "check:ci-embed-asset-versions",
                "ci": {
                    "kind": "step",
                    "job": "quality-go",
                    "step": "Check embedded asset versions match their pins",
                },
            }
        ],
    )
    compute = _fake_compute(gate_step_p90_seconds={"check:ci-embed-asset-versions": 1.2})
    rc = br.refresh_lane_durations(path, limit=10, compute=compute)
    assert rc == 0
    data = json.loads(path.read_text())
    assert data["gate_step_p90_seconds"] == {"check:ci-embed-asset-versions": 1.2}


def test_refresh_lane_durations_merges_and_prunes_gate_step_p90_seconds(tmp_path):
    """A previously-committed id the lock no longer names as a step gate is dropped on refresh, the same ADD-and-PRUNE shape `units` already gets from `prune_units_to_manifests`."""
    path = _lane_durations_path(tmp_path)
    path.write_text(
        json.dumps(
            {
                "refreshed_at": "2026-01-01T00:00:00Z",
                "concurrency": 20,
                "jobs": {},
                "units": {},
                "gate_step_p90_seconds": {"check:kept": 3.0, "check:retired": 99.0},
            }
        )
    )
    _write_gates_lock(
        tmp_path,
        [{"id": "check:kept", "ci": {"kind": "step", "job": "quality-code", "step": "Lint"}}],
    )
    compute = _fake_compute(gate_step_p90_seconds={"check:kept": 4.0})
    rc = br.refresh_lane_durations(path, limit=10, compute=compute)
    assert rc == 0
    data = json.loads(path.read_text())
    assert data["gate_step_p90_seconds"] == {"check:kept": 4.0}


def test_refresh_lane_durations_still_refuses_when_only_gate_step_p90_seconds_would_be_empty(
    tmp_path,
):
    """CONTROL: `gate_step_p90_seconds` joins the "nothing measured" refusal set."""
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20, "jobs": {}, "units": {}}))
    rc = br.refresh_lane_durations(path, limit=10, compute=_fake_compute())
    assert rc == 1
    assert json.loads(path.read_text())["refreshed_at"] is None


def test_compute_lane_durations_reports_gate_step_p90_seconds(tmp_path, monkeypatch):
    """Integration: a fixture ci.yml/ci-quality.yml plus a fixture gates.lock.json produce a gate's own step p90 from the same PR-full job sample job_p90_minutes already walks -- no extra network call."""
    root = _write_fixture_workflows(tmp_path)
    _write_gates_lock(
        root,
        [{"id": "check:lint", "ci": {"kind": "step", "job": "quality-code", "step": "Lint"}}],
    )

    def fake_fetch_runs(_repo, _workflow, event, _branch, _status, _limit):
        return [{"id": 1, "created_at": "2026-09-27T00:00:00Z"}] if event == "pull_request" else []

    def fake_fetch_jobs(_repo, _run_id):
        return [
            {
                "name": "Quality / Code (1)",
                "conclusion": "success",
                "started_at": "2026-09-27T00:00:00Z",
                "completed_at": "2026-09-27T00:14:00Z",
                "steps": [
                    {
                        "name": "Lint",
                        "conclusion": "success",
                        "started_at": "2026-09-27T00:00:00Z",
                        "completed_at": "2026-09-27T00:00:30Z",
                    }
                ],
            }
        ]

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "fetch_jobs", fake_fetch_jobs)
    computed = br.compute_lane_durations(
        root=root, list_artifacts=lambda *_a: [], download=lambda *_a: b""
    )
    assert computed["gate_step_p90_seconds"] == {"check:lint": pytest.approx(30.0)}


# --------------------------------------------------------------------------- variantCosts: measured from job logs ---------------------------------------------------------------------------

# A trimmed E2E Workers (fedora-43, 1/8) log in the shape MEASURED on job 108948938590 (run 36427771349): colour codes, the log's own stamp, then the reporter's bracketed START stamp and the title path. 01 is a manifest unit, 13-postgres's first describe is bucket part1, 12a is a `--also` suite.
_E2E_FIXTURE_LINES = (
    '2026-09-28T13:57:12.2806208Z   ALSO=(--also "12a-full-integration-repository.test.ts")',
    "2026-09-28T14:00:42.4365025Z \x1b[32m  ✓ VM reset completed in 204.4s\x1b[0m",
    "2026-09-28T14:01:24.9305467Z [2026-09-28T14:01:24.000Z]  > test-01 > 01-system-checks.test.ts > System Functions @bridge @smoke > ping should return pong (0.8s, passed)",
    "2026-09-28T14:01:26.0642838Z [2026-09-28T14:01:25.000Z]  > test-01 > 01-system-checks.test.ts > System Functions @bridge @smoke > hello (0.7s, passed)",
    "2026-09-28T14:01:40.0000000Z \x1b[2m[2026-09-28T14:01:34.000Z]  > test-12 > 12a-full-integration-repository.test.ts > Full Repository Workflow @bridge @integration > 1.1 ping (0.5s, passed)\x1b[0m",
    "2026-09-28T14:03:00.0000000Z [2026-09-28T14:02:04.000Z]  > test-13 > 13-postgres-fork-isolation.test.ts > PostgreSQL Data Persistence @bridge @integration > writes (5.0s, passed)",
    "2026-09-28T14:05:00.0000000Z [2026-09-28T14:04:00.000Z]  > test-13 > 13-postgres-fork-isolation.test.ts > Repository Fork Data Inheritance @bridge @integration > forks (5.0s, passed)",
    "2026-09-28T14:05:30.0000000Z Bridge Test Teardown",
    "2026-09-28T14:05:34.0000000Z [TextFileReporter] E2E_SKIPPED=0",
    "2026-09-28T14:05:34.1000000Z ✓ E2E tests passed",
)
_E2E_FIXTURE_LOG = "\n".join(_E2E_FIXTURE_LINES)
_BUCKETS = {
    "PostgreSQL Data Persistence @bridge @integration": "part1",
    "Repository Fork Data Inheritance @bridge @integration": "part1",
}
_MANIFEST_IDS = {
    "e2e-workers:01-system-checks.test.ts",
    "e2e-workers:13-postgres-fork-isolation.test.ts#part1",
}


def _job(name, started, completed, steps=(), job_id=1, conclusion="success"):
    return {
        "id": job_id,
        "name": name,
        "conclusion": conclusion,
        "started_at": started,
        "completed_at": completed,
        "steps": list(steps),
    }


def test_parse_e2e_log_spans_measures_wall_spans_start_to_next_start_and_last_to_e2e_skipped():
    spans = br.parse_e2e_log_spans(_E2E_FIXTURE_LOG, _BUCKETS)
    assert (
        spans
        == {
            "01-system-checks.test.ts": 10_000.0,  # 14:01:24 -> 14:01:34, not the 1.5s of test time
            "12a-full-integration-repository.test.ts": 30_000.0,
            "13-postgres-fork-isolation.test.ts#part1": 210_000.0,  # 14:02:04 -> the E2E_SKIPPED line at 14:05:34
        }
    )


def test_parse_e2e_log_spans_is_none_for_a_truncated_log_with_no_end_line():
    truncated = "\n".join(
        line for line in _E2E_FIXTURE_LOG.splitlines() if "E2E_SKIPPED" not in line
    )
    assert br.parse_e2e_log_spans(truncated, _BUCKETS) is None
    assert br.parse_e2e_log_spans("2026-09-28T14:05:34.0000000Z E2E_SKIPPED=0", _BUCKETS) is None


def test_parse_e2e_log_spans_without_bucket_titles_keeps_the_file_whole():
    spans = br.parse_e2e_log_spans(_E2E_FIXTURE_LOG, None)
    assert spans is not None
    assert spans["13-postgres-fork-isolation.test.ts"] == 210_000.0


def test_filter_variant_log_keeps_only_the_lines_the_derivation_reads():
    filtered = br.filter_variant_log(_E2E_FIXTURE_LOG + "\n2026-09-28T13:42:11.1852855Z TOTAL 372s")
    assert "\x1b[" not in filtered
    assert "VM reset" not in filtered
    assert "ALSO=" not in filtered
    assert filtered.count(".test.ts >") == 5
    assert "E2E_SKIPPED=0" in filtered
    assert "TOTAL 372s" in filtered
    assert br.parse_e2e_log_spans(filtered, _BUCKETS) == br.parse_e2e_log_spans(
        _E2E_FIXTURE_LOG, _BUCKETS
    )


def test_e2e_variant_measurement_counts_an_also_suite_as_the_legs_extra_and_the_rest_as_fixed():
    job = _job(
        "Tests + Infra / E2E Workers (fedora-43, 1/8)",
        "2026-09-28T13:53:34Z",
        "2026-09-28T14:07:34Z",
    )  # 14.0 min wall
    m = br.e2e_variant_measurement(job, _E2E_FIXTURE_LOG, _MANIFEST_IDS, _BUCKETS)
    assert m is not None
    assert (m["variant"], m["leg"]) == ("fedora-43", 1)
    assert m["units"] == {
        "e2e-workers:01-system-checks.test.ts": 10_000.0,
        "e2e-workers:13-postgres-fork-isolation.test.ts#part1": 210_000.0,
    }
    assert m["extra_minutes"] == pytest.approx(0.5)
    # fixed = wall - EVERY span (the also suite included): 14.0 - 250s/60
    assert m["fixed_minutes"] == pytest.approx(14.0 - 250 / 60)


def test_e2e_variant_measurement_is_none_without_a_leg_suffix_or_a_parseable_log():
    job = _job("Tests + Infra / E2E Ceph", "2026-09-28T13:53:34Z", "2026-09-28T14:07:34Z")
    assert br.e2e_variant_measurement(job, _E2E_FIXTURE_LOG, _MANIFEST_IDS, _BUCKETS) is None
    leg = _job(
        "Tests + Infra / E2E Workers (debian-13, 2/8)",
        "2026-09-28T13:53:34Z",
        "2026-09-28T14:07:34Z",
    )
    assert br.e2e_variant_measurement(leg, "no tests here", _MANIFEST_IDS, _BUCKETS) is None


_PREP_STEP = {
    "name": "Tutorial prep: add second worker",
    "conclusion": "success",
    "started_at": "2026-09-28T13:34:58Z",
    "completed_at": "2026-09-28T13:35:58Z",
}


def test_ops_variant_measurement_is_the_job_wall_minus_the_tutorials_and_no_leg_extra():
    # MEASURED shape: OPS Provision (linux-amd64, 3/4) on run 36427771349, 10:16 wall, TOTAL 372s. Every prep step outside the sequence is fixed cost on every leg, so none is subtracted.
    job = _job(
        "OPS Tests / OPS Provision (linux-amd64, 3/4)",
        "2026-09-28T13:32:03Z",
        "2026-09-28T13:42:19Z",
        steps=[_PREP_STEP],
    )
    m = br.ops_variant_measurement(job, "2026-09-28T13:42:11.1852855Z TOTAL 372s\n")
    assert m is not None
    assert (m["variant"], m["leg"]) == ("linux-amd64", 3)
    assert m["extra_minutes"] is None
    assert m["fixed_minutes"] == pytest.approx(616 / 60 - 372 / 60)
    job1 = _job(
        "OPS Tests / OPS Provision (linux-amd64, 1/4)",
        "2026-09-28T13:32:07Z",
        "2026-09-28T13:37:56Z",
        steps=[_PREP_STEP],
    )
    m1 = br.ops_variant_measurement(job1, "2026-09-28T13:37:00.0Z TOTAL 100s\n")
    assert m1 is not None
    assert m1["extra_minutes"] is None
    assert br.ops_variant_measurement(job1, "no total line") is None


def test_aggregate_variant_costs_is_p90_per_variant_with_extras_only_on_legs_that_measured_one():
    rows = [
        {
            "variant": "debian-13",
            "leg": 1,
            "fixed_minutes": f,
            "extra_minutes": None,
            "units": {"u": u},
        }
        for f, u in ((5.0, 1000.0), (6.0, 2000.0), (7.0, 3000.0))
    ] + [
        {"variant": "fedora-43", "leg": 1, "fixed_minutes": 8.0, "extra_minutes": 3.0, "units": {}}
    ]
    out = br.aggregate_variant_costs({"test-e2e-workers": rows})
    assert out["test-e2e-workers"]["debian-13"] == {"fixedMinutes": 6.8, "units": {"u": 2800}}
    assert out["test-e2e-workers"]["fedora-43"] == {
        "fixedMinutes": 8.0,
        "legExtraMinutes": {"1": 3.0},
        "units": {},
    }


def test_merge_variant_costs_never_drops_an_unmeasured_value_and_names_every_keep():
    existing = {
        "test-e2e-workers": {
            "debian-13": {
                "fixedMinutes": 5.0,
                "legExtraMinutes": {"1": 2.0},
                "units": {"a": 1, "b": 2},
            },
            "oracle-10": {"fixedMinutes": 8.0, "units": {"a": 9}},
        },
        "ops-tutorials": {"linux-amd64": {"fixedMinutes": 4.0, "units": {}}},
    }
    computed = {"test-e2e-workers": {"debian-13": {"fixedMinutes": 5.5, "units": {"a": 10}}}}
    merged, notes = br.merge_variant_costs(existing, computed)
    assert merged["test-e2e-workers"]["debian-13"] == {
        "fixedMinutes": 5.5,
        "legExtraMinutes": {"1": 2.0},
        "units": {"a": 10, "b": 2},
    }
    assert merged["test-e2e-workers"]["oracle-10"] == existing["test-e2e-workers"]["oracle-10"]
    assert merged["ops-tutorials"] == existing["ops-tutorials"]
    joined = "\n".join(notes)
    for fragment in ("[ops-tutorials]", "[oracle-10]", "legExtraMinutes[1]", ": b"):
        assert fragment in joined


def test_refresh_keeps_the_prior_variant_costs_when_nothing_measured_them_and_says_so(
    tmp_path, capsys
):
    path = tmp_path / "lane-durations.json"
    prior = {"test-e2e-workers": {"debian-13": {"fixedMinutes": 5.71, "units": {}}}}
    path.write_text(
        json.dumps(
            {
                "refreshed_at": None,
                "concurrency": 20,
                "jobs": {},
                "units": {},
                "variantCosts": prior,
            }
        )
    )
    rc = br.refresh_lane_durations(
        path, limit=10, compute=_fake_compute(jobs={"quality-code": 1.0})
    )
    assert rc == 0
    assert json.loads(path.read_text())["variantCosts"] == prior
    assert "variantCosts[test-e2e-workers]: no leg measured" in capsys.readouterr().err


def test_refresh_writes_measured_variant_costs(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20, "jobs": {}, "units": {}}))
    measured = {"ops-tutorials": {"linux-amd64": {"fixedMinutes": 4.1, "units": {}}}}
    rc = br.refresh_lane_durations(
        path,
        limit=10,
        compute=_fake_compute(variant_costs=measured, variant_legs={"ops-tutorials": 4}),
    )
    assert rc == 0
    assert json.loads(path.read_text())["variantCosts"] == measured


def test_a_refresh_moves_a_priced_variant_lane_only_on_three_runs(tmp_path, capsys):
    """variantCosts follows the other sections' evidence rule at lane level: fewer than `MIN_VARIANT_RUNS` runs of leg logs keep a lane the table prices (named), three replace it, and a lane new to the table is written from one."""
    prior = {"test-e2e-workers": {"ubuntu-24.04": {"fixedMinutes": 5.4, "units": {}}}}
    measured = {
        "test-e2e-workers": {"ubuntu-24.04": {"fixedMinutes": 4.37, "units": {}}},
        "ops-tutorials": {"linux-amd64": {"fixedMinutes": 3.34, "units": {}}},
    }
    for runs, expected_e2e in ((1, 5.4), (2, 5.4), (3, 4.37)):
        path = tmp_path / ("lane-durations-%d.json" % runs)
        path.write_text(
            json.dumps({"concurrency": 20, "jobs": {}, "units": {}, "variantCosts": prior})
        )
        compute = _fake_compute(
            variant_costs=measured,
            measured_runs={"variant_costs": {"test-e2e-workers": runs, "ops-tutorials": 1}},
        )
        assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
        written = json.loads(path.read_text())["variantCosts"]
        assert written["test-e2e-workers"]["ubuntu-24.04"]["fixedMinutes"] == expected_e2e
        assert written["ops-tutorials"]["linux-amd64"]["fixedMinutes"] == 3.34
        err = capsys.readouterr().err
        assert ("1 variantCosts entr(ies)" in err) is (runs < br.MIN_VARIANT_RUNS)


def test_a_refresh_counts_variant_evidence_per_variant_not_per_lane(tmp_path):
    """One lane, two variants: ubuntu-24.04 priced from three runs moves, fedora-43 priced from two runs keeps its committed value."""
    prior = {
        "test-e2e-workers": {
            "ubuntu-24.04": {"fixedMinutes": 5.4, "units": {}},
            "fedora-43": {"fixedMinutes": 6.0, "units": {}},
        }
    }
    measured = {
        "test-e2e-workers": {
            "ubuntu-24.04": {"fixedMinutes": 4.37, "units": {}},
            "fedora-43": {"fixedMinutes": 3.0, "units": {}},
        }
    }
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"concurrency": 20, "jobs": {}, "units": {}, "variantCosts": prior}))
    compute = _fake_compute(
        variant_costs=measured,
        measured_runs={
            "variant_costs": {"test-e2e-workers": 3},
            "variant_entries": {
                "test-e2e-workers/ubuntu-24.04": 3,
                "test-e2e-workers/fedora-43": 2,
            },
        },
    )
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    written = json.loads(path.read_text())["variantCosts"]["test-e2e-workers"]
    assert written["ubuntu-24.04"]["fixedMinutes"] == 4.37
    assert written["fedora-43"]["fixedMinutes"] == 6.0


def test_a_variant_priced_from_one_run_keeps_its_value_and_two_runs_do_not_move_it(
    tmp_path, capsys
):
    """The incident shape: a priced variant whose legs came from one transient run (5.4 -> 12.78) keeps its committed fixedMinutes and is named as kept; at `MIN_VARIANT_RUNS` runs it is re-priced. CONTROL: the old two-run rule (`MIN_DRIFT_RUNS`) would have re-priced it from two."""
    prior = {"test-e2e-workers": {"ubuntu-24.04": {"fixedMinutes": 5.4, "units": {}}}}
    measured = {"test-e2e-workers": {"ubuntu-24.04": {"fixedMinutes": 12.78, "units": {}}}}
    assert br.MIN_VARIANT_RUNS == 3
    assert br.MIN_DRIFT_RUNS < br.MIN_VARIANT_RUNS
    for runs, expected in ((1, 5.4), (2, 5.4), (3, 12.78), (4, 12.78)):
        path = tmp_path / ("ld-%d.json" % runs)
        path.write_text(
            json.dumps({"concurrency": 20, "jobs": {}, "units": {}, "variantCosts": prior})
        )
        compute = _fake_compute(
            variant_costs=measured,
            measured_runs={
                "variant_costs": {"test-e2e-workers": runs},
                "variant_entries": {"test-e2e-workers/ubuntu-24.04": runs},
            },
        )
        assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
        written = json.loads(path.read_text())["variantCosts"]["test-e2e-workers"]
        assert written["ubuntu-24.04"]["fixedMinutes"] == expected
        err = capsys.readouterr().err
        if expected == 5.4:
            assert "fewer than 3 sampled run(s) KEEP" in err
            assert "test-e2e-workers/ubuntu-24.04" in err
        else:
            assert "variantCosts entr(ies)" not in err


def test_the_check_never_judges_variant_costs(tmp_path):
    """`--check` computes without variant logs, so variantCosts has no drift verdict: a variant whose measured fixedMinutes moved 137% is no finding, at one run or at `MIN_VARIANT_RUNS`. CONTROL: the same move on a job entry is."""
    path = tmp_path / "lane-durations.json"
    committed = {"test-e2e-workers": {"ubuntu-24.04": {"fixedMinutes": 5.4, "units": {}}}}
    drifted = {"test-e2e-workers": {"ubuntu-24.04": {"fixedMinutes": 12.78, "units": {}}}}
    path.write_text(json.dumps(_committed(jobs={"j": 5.0}, variantCosts=committed)))
    for runs in (1, br.MIN_VARIANT_RUNS):
        compute = _fake_compute(
            jobs={"j": 5.0},
            variant_costs=drifted,
            measured_runs={
                "jobs": {"j": runs},
                "variant_costs": {"test-e2e-workers": runs},
            },
        )
        assert br.check_lane_durations(path, limit=10, compute=compute) == 0
    control = _fake_compute(jobs={"j": 11.0})
    assert br.check_lane_durations(path, limit=10, compute=control) == 1


def test_a_lane_with_two_thin_variants_is_counted_as_two_entries(tmp_path, capsys):
    """The kept-on-thin summary counts `variantCosts` entries, one `lane/variant` each, so a lane with two thin variants reads 2 and names both."""
    prior = {
        "test-e2e-workers": {
            "ubuntu-24.04": {"fixedMinutes": 5.4, "units": {}},
            "fedora-43": {"fixedMinutes": 6.0, "units": {}},
        }
    }
    measured = {
        "test-e2e-workers": {
            "ubuntu-24.04": {"fixedMinutes": 4.37, "units": {}},
            "fedora-43": {"fixedMinutes": 3.0, "units": {}},
        }
    }
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"concurrency": 20, "jobs": {}, "units": {}, "variantCosts": prior}))
    compute = _fake_compute(
        variant_costs=measured,
        measured_runs={
            "variant_costs": {"test-e2e-workers": 1},
            "variant_entries": {
                "test-e2e-workers/ubuntu-24.04": 1,
                "test-e2e-workers/fedora-43": 1,
            },
        },
    )
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    err = capsys.readouterr().err
    assert "2 variantCosts entr(ies)" in err
    assert "test-e2e-workers/fedora-43, test-e2e-workers/ubuntu-24.04" in err


def test_cached_variant_log_fetches_once_and_caches_only_the_filtered_lines(tmp_path):
    calls = []

    def fetch(_repo, job_id):
        calls.append(job_id)
        return _E2E_FIXTURE_LOG

    first = br.cached_variant_log("o/r", 7, tmp_path, fetch)
    second = br.cached_variant_log("o/r", 7, tmp_path, fetch)
    assert calls == [7]
    assert first == second == br.filter_variant_log(_E2E_FIXTURE_LOG)


def test_cached_variant_log_caches_nothing_when_the_fetch_fails(tmp_path):
    def fetch(_repo, _job_id):
        raise br.ghx.GhBadOutputError([], 1, "boom", br.ghx.FAILURE_FAILED)

    with pytest.raises(br.ghx.GhError):
        br.cached_variant_log("o/r", 8, tmp_path, fetch)
    assert not (tmp_path / "8.txt").exists()


def test_collect_variant_costs_prices_each_variant_from_its_own_legs_logs(tmp_path):
    shards = tmp_path / ".ci" / "config" / "shards"
    shards.mkdir(parents=True)
    (shards / "test-e2e-workers.json").write_text(
        json.dumps(
            {
                "lane": "test-e2e-workers",
                "of": 8,
                "legs": [{"index": 1, "ids": sorted(_MANIFEST_IDS)}],
            }
        )
    )
    e2e = _job(
        "Tests + Infra / E2E Workers (fedora-43, 1/8)",
        "2026-09-28T13:53:34Z",
        "2026-09-28T14:07:34Z",
        job_id=11,
    )
    ops = _job(
        "OPS Tests / OPS Provision (linux-amd64, 3/4)",
        "2026-09-28T13:32:03Z",
        "2026-09-28T13:42:19Z",
        [_PREP_STEP],
        job_id=12,
    )
    failed = _job(
        "Tests + Infra / E2E Workers (debian-13, 1/8)",
        "2026-09-28T13:53:34Z",
        "2026-09-28T14:07:34Z",
        job_id=13,
        conclusion="failure",
    )
    logs = {11: _E2E_FIXTURE_LOG, 12: "2026-09-28T13:42:11.1Z TOTAL 372s\n"}
    fetched = []

    def fetch(_repo, job_id):
        fetched.append(job_id)
        return logs[job_id]

    pats = {
        "test-e2e-workers": re.compile(r"^Tests \+ Infra / E2E Workers \(.+?, .+?/8\)$"),
        "ops-vm-provision": re.compile(r"^OPS Tests / OPS Provision \(.+?, .+?/.+?\)$"),
    }
    runs: dict[str, int] = {}
    costs, legs = br.collect_variant_costs(
        "o/r",
        [[e2e, ops, failed]],
        pats,
        tmp_path,
        bucket_titles=_BUCKETS,
        fetch_log=fetch,
        cache_dir=tmp_path / "cache",
        runs=runs,
    )
    assert sorted(fetched) == [11, 12]  # the failed leg is never read
    assert legs == {"test-e2e-workers": 1, "ops-tutorials": 1}
    assert runs == {"test-e2e-workers": 1, "ops-tutorials": 1}
    # The same e2e leg in a second run is a second run of evidence; the failed leg still counts for nothing.
    again = dict(e2e, id=14)
    logs[14] = _E2E_FIXTURE_LOG
    runs.clear()
    br.collect_variant_costs(
        "o/r",
        [[e2e, ops, failed], [again]],
        pats,
        tmp_path,
        bucket_titles=_BUCKETS,
        fetch_log=fetch,
        cache_dir=tmp_path / "cache",
        runs=runs,
    )
    assert runs == {"test-e2e-workers": 2, "ops-tutorials": 1}
    assert costs["test-e2e-workers"]["fedora-43"]["legExtraMinutes"] == {"1": 0.5}
    assert costs["test-e2e-workers"]["fedora-43"]["units"] == {
        "e2e-workers:01-system-checks.test.ts": 10000,
        "e2e-workers:13-postgres-fork-isolation.test.ts#part1": 210000,
    }
    assert costs["ops-tutorials"]["linux-amd64"] == {
        "fixedMinutes": round(616 / 60 - 372 / 60, 2),
        "units": {},
    }


def _wall_job(name: str, minutes: float, conclusion: str = "success") -> dict:
    return {
        "name": name,
        "conclusion": conclusion,
        "started_at": "2026-09-30T00:00:00Z",
        "completed_at": "2026-09-30T00:%02d:%02dZ" % (int(minutes), round((minutes % 1) * 60)),
    }


def test_main_push_only_p90_measures_a_job_no_pr_run_ran():
    """The release chain is skipped on every PR, so check-lane-budget.ts check 2 saw it UNCHECKED forever; it is measured from the main-push sample instead."""
    pr = [[_wall_job("Pipeline Sentinel", 5, "skipped"), _wall_job("Lint", 4)]]
    main = [
        [_wall_job("Pipeline Sentinel", 1), _wall_job("Lint", 9)],
        [_wall_job("Pipeline Sentinel", 2), _wall_job("Check Release State", 0.5)],
    ]
    assert br.main_push_only_p90(pr, main) == {
        "Pipeline Sentinel": 2.0,  # nearest-rank p90 of 1.0 and 2.0: under 10 samples, the max
        "Check Release State": 0.5,
    }


def test_main_push_only_p90_never_replaces_a_job_that_ran_on_a_pr():
    """CONTROL: a job that RAN on a PR is the PR sample's, even when it never succeeded there (CI Complete fails on every PR run through a carried check). Its main-push number is not used."""
    pr = [[_wall_job("CI Complete", 1, "failure"), _wall_job("Lint", 4)]]
    main = [[_wall_job("CI Complete", 2), _wall_job("Lint", 9)]]
    assert br.main_push_only_p90(pr, main) == {}


def test_main_push_only_p90_ignores_a_main_job_with_no_success():
    """A main-push job that failed or was skipped has no wall sample, so no number is written for it (unknown stays unknown)."""
    main = [
        [_wall_job("Finalize Release Sentinel", 3, "failure"), _wall_job("Deploy", 0, "skipped")]
    ]
    assert br.main_push_only_p90([], main) == {}


def test_the_refresh_writes_main_push_only_jobs_without_touching_pr_numbers(monkeypatch, tmp_path):
    """End to end through compute_lane_durations: the PR job keeps its PR p90, the main-push-only job takes its main-push p90."""
    runs = {"pull_request": [{"id": 1}], "push": [{"id": 2}]}
    jobs = {
        1: [_wall_job("Lint", 4), _wall_job("Check Release State", 0, "skipped")],
        2: [_wall_job("Lint", 9), _wall_job("Check Release State", 0.5)],
    }
    monkeypatch.setattr(br, "fetch_runs", lambda *a, **_k: runs[a[2]])
    monkeypatch.setattr(br, "fetch_jobs", lambda _repo, run_id: jobs[run_id])
    monkeypatch.setattr(br, "lane_display_patterns", lambda *_a: {})
    monkeypatch.setattr(br, "collect_unit_durations", lambda *_a, **_k: ({}, []))
    computed = br.compute_lane_durations(
        root=tmp_path, list_artifacts=lambda *_a: [], download=lambda *_a: b""
    )
    assert computed["job_p90_minutes"] == {"Lint": 4.0, "Check Release State": 0.5}


# --------------------------------------------------------------------------- finding keys (review d21f5510.1) ---------------------------------------------------------------------------


def _keys(text: str) -> list[str]:
    return [
        line[len("::finding::") :] for line in text.splitlines() if line.startswith("::finding::")
    ]


def test_every_lane_duration_finding_class_emits_its_key(tmp_path, capsys):
    """One finding of each class, and each prints `::finding::lane-durations:<class>:<subject>`: the lane, unit or job, never the count, the run id or the measured number."""
    path = tmp_path / "lane-durations.json"
    path.write_text(
        json.dumps(
            _committed(
                jobs={"quality-code": 2.0},
                units={"e2e:slow.spec.ts": 100_000.0},
                defaultUnitMs={"quality-pytest": 20_000},
                job_max_seconds={"jobs": {"Validate Promotion": {"observed_max_seconds": 100}}},
            )
        )
    )
    compute = _fake_compute(
        missing_artifact_lanes=["ops-tutorials", "test-renet-go"],
        stale_sample=["run 1 is 28.2 day(s) old", "run 2 is 30.0 day(s) old"],
        jobs={"quality-code": 13.0},
        job_max_seconds={"Validate Promotion": {"observed_max_seconds": 400}},
        **_measured(
            {
                "e2e:slow.spec.ts": _runs([400_000.0], [400_000.0]),
                "pytest:.ci/new_and_slow.py": _runs([400_000.0]),
            }
        ),
    )
    assert br.check_lane_durations(path, limit=10, compute=compute) == 1
    keys = _keys(capsys.readouterr().err)
    assert set(keys) >= {
        "lane-durations:no-unit-artifacts:ops-tutorials",
        "lane-durations:no-unit-artifacts:test-renet-go",
        "lane-durations:stale-sample",
        "lane-durations:leg-over-budget:quality-code",
        "lane-durations:drift:job:quality-code",
        "lane-durations:drift:unit:e2e:slow.spec.ts",
        "lane-durations:drift:leg-sum:e2e",
        "lane-durations:unpriced-unit:pytest:.ci/new_and_slow.py",
        "lane-durations:drift:job-max:Validate-Promotion",
    }, keys
    assert len(keys) == len(set(keys)), "one line per key: two stale runs are one finding class"
    assert not any(ch.isdigit() for k in keys for ch in k.split(":")[1]), keys


def test_a_lane_duration_key_does_not_move_with_the_numbers(tmp_path, capsys):
    """The same missing lane over a different sample size, on another day, keeps its key."""
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed()))
    seen = []
    for limit in (10, 25):
        compute = _fake_compute(missing_artifact_lanes=["quality-pytest"])
        assert br.check_lane_durations(path, limit=limit, compute=compute) == 1
        seen.append(_keys(capsys.readouterr().err))
    assert seen[0] == seen[1] == ["lane-durations:no-unit-artifacts:quality-pytest"]


def test_a_green_lane_duration_check_emits_no_key(tmp_path, capsys):
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed(jobs={"test-e2e-workers": 5.5})))
    compute = _fake_compute(jobs={"test-e2e-workers": 5.5})
    assert br.check_lane_durations(path, limit=10, compute=compute) == 0
    captured = capsys.readouterr()
    assert _keys(captured.err + captured.out) == []


def test_an_unreadable_lane_durations_file_is_keyed(tmp_path, capsys):
    path = tmp_path / "lane-durations.json"
    path.write_text("{not json")
    assert br.check_lane_durations(path, limit=10, compute=_fake_compute()) == 1
    assert _keys(capsys.readouterr().err) == ["lane-durations:unreadable"]


def test_control_an_unkeyed_lane_duration_finding_class_is_refused(tmp_path, monkeypatch):
    """A NEW finding class added as a bare string would fail the gate with no key and sit unseen beside carried ones. Planted: the over-budget finder is made to add a plain string, and the check raises instead of printing it."""
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(_committed()))
    real = br.unit_drift_findings

    def unkeyed(*args, **kwargs):
        findings, lanes = real(*args, **kwargs)
        return [*findings, "a new finding class nobody keyed"], lanes

    monkeypatch.setattr(br, "unit_drift_findings", unkeyed)
    with pytest.raises(TypeError, match="unkeyed finding"):
        br.check_lane_durations(path, limit=10, compute=_fake_compute())


def _run_aged(days: float, now: float) -> dict:
    stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now - days * 86_400))
    return {"id": 1, "created_at": stamp}


def test_a_lane_is_unmeasurable_unless_a_run_inside_the_retention_finished_its_job():
    now = 1_800_000_000.0
    lane = "ops-tutorials"
    patterns = {lane: re.compile(r"^Ops Tutorials")}
    done = [{"name": "Ops Tutorials (1/2)", "conclusion": "success"}]
    cut = [{"name": "Ops Tutorials (1/2)", "conclusion": "cancelled"}]

    def split(runs, jobs, days=3, pats=patterns):
        return br.split_unmeasurable_lanes([lane], runs, jobs, pats, days, now)

    # Every run past the retention: nothing could hold an artifact.
    assert split([_run_aged(4, now), _run_aged(9, now)], [done, done]) == ([], [lane])
    # A fresh run cancelled before the lane's job finished uploads nothing either.
    assert split([_run_aged(0.1, now), _run_aged(4, now)], [cut, done]) == ([], [lane])
    # CONTROL: a fresh run that finished the lane's job and still left no artifact is the finding.
    assert split([_run_aged(0.1, now), _run_aged(4, now)], [done, done]) == ([lane], [])
    # CONTROLS, each failing closed: an unread retention record, a run with no date, a lane with no pattern.
    assert split([_run_aged(4, now)], [done], days=None) == ([lane], [])
    assert split([{"id": 2, "created_at": None}], [done]) == ([lane], [])
    assert split([_run_aged(4, now), {"id": 2, "created_at": None}], [done, cut]) == ([lane], [])
    assert split([_run_aged(0.1, now)], [cut], pats={}) == ([lane], [])
    assert br.split_unmeasurable_lanes([], [_run_aged(4, now)], [done], patterns, 3, now) == (
        [],
        [],
    )


def test_the_artifact_retention_is_read_from_the_committed_record(tmp_path):
    assert br.artifact_retention_days(br.paths.repo_root()) == 3
    assert br.artifact_retention_days(tmp_path) is None
    record = tmp_path / br.ACTIONS_RETENTION_REL_PATH
    record.parent.mkdir(parents=True)
    record.write_text('{"days": true}', encoding="utf-8")
    assert br.artifact_retention_days(tmp_path) is None


# --------------------------------------------------------------------------- job_p90_plans: which leg a measured p90 ran ---------------------------------------------------------------------------


def _plan_job(name: str, minutes: float = 5.0) -> dict[str, Any]:
    return {
        "name": name,
        "conclusion": "success",
        "started_at": "2026-10-13T10:00:00Z",
        "completed_at": "2026-10-13T10:%02d:00Z" % minutes,
    }


def _manifest(of: int, legs: list[list[str]]) -> str:
    return json.dumps(
        {
            "lane": "lane-x",
            "of": of,
            "legs": [{"index": i + 1, "ids": ids} for i, ids in enumerate(legs)],
        }
    )


_PLAN_PATTERNS = {"lane-x": re.compile(r"^Q / X(?: \(.*\))?$")}


def test_leg_plan_hash_pins_the_literal_check_lane_budget_reads():
    """The TS selftest pins the same literal (`legPlanHash`); a drift between the two would set every measurement aside, or none."""
    assert br.leg_plan_hash(["pytest:a.py", "pytest:b.py"]) == "6d63c78d64a1f6c7"


def test_job_p90_plans_reads_each_run_s_own_plan_and_keeps_every_leg_a_name_ran():
    runs = [{"id": 1, "head_sha": "new"}, {"id": 2, "head_sha": "old"}]
    jobs = [[_plan_job("Q / X (1/2)"), _plan_job("Q / X (2/2)")], [_plan_job("Q / X (2/2)")]]
    files = {
        ("new", ".ci/config/shards/lane-x.json"): _manifest(2, [["a"], ["b", "c"]]),
        ("old", ".ci/config/shards/lane-x.json"): _manifest(2, [["a", "b"], ["c"]]),
    }
    plans = br.job_p90_plans(runs, jobs, _PLAN_PATTERNS, lambda sha, rel: files.get((sha, rel)))
    assert plans == {
        "Q / X (1/2)": [br.leg_plan_hash(["a"])],
        "Q / X (2/2)": sorted([br.leg_plan_hash(["b", "c"]), br.leg_plan_hash(["c"])]),
    }


def test_job_p90_plans_records_nothing_for_a_name_it_cannot_trace():
    """Unknown is the strict side: a name any of whose samples is untraceable gets no entry, so the gate counts its p90 against today's leg."""
    runs: list[dict[str, Any]] = [{"id": 1, "head_sha": "a"}, {"id": 2}, {"id": 3, "head_sha": "b"}]
    jobs = [[_plan_job("Q / X (1/2)")], [_plan_job("Q / X (1/2)")], [_plan_job("Q / X (2/2)")]]
    files = {
        ("a", ".ci/config/shards/lane-x.json"): _manifest(2, [["a"], ["b"]]),
        # A three-leg plan cannot be the plan a "2/2" name ran.
        ("b", ".ci/config/shards/lane-x.json"): _manifest(3, [["a"], ["b"], ["c"]]),
    }
    plans = br.job_p90_plans(runs, jobs, _PLAN_PATTERNS, lambda sha, rel: files.get((sha, rel)))
    assert plans == {}


def test_job_p90_plans_skips_failed_jobs_and_lanes_with_no_manifest():
    runs = [{"id": 1, "head_sha": "a"}]
    failed = {**_plan_job("Q / X (1/1)"), "conclusion": "failure"}
    plans = br.job_p90_plans(runs, [[failed]], _PLAN_PATTERNS, lambda _sha, _rel: None)
    assert plans == {}
    plans = br.job_p90_plans(
        runs, [[_plan_job("Q / X (1/1)")]], _PLAN_PATTERNS, lambda _sha, _rel: None
    )
    assert plans == {}


def test_job_p90_plans_drops_a_name_with_one_sample_from_a_commit_with_no_manifest():
    """A sample from before the lane was sharded ran another plan, so it cannot be priced against today's leg even when the other samples trace."""
    runs = [{"id": 1, "head_sha": "new"}, {"id": 2, "head_sha": "before-sharding"}]
    jobs = [[_plan_job("Q / X (1/2)")], [_plan_job("Q / X (1/2)")]]
    files = {("new", ".ci/config/shards/lane-x.json"): _manifest(2, [["a"], ["b"]])}
    plans = br.job_p90_plans(runs, jobs, _PLAN_PATTERNS, lambda sha, rel: files.get((sha, rel)))
    assert plans == {}
    # CONTROL: the same name traced from the one commit that has a manifest keeps its entry.
    plans = br.job_p90_plans(
        runs[:1], jobs[:1], _PLAN_PATTERNS, lambda sha, rel: files.get((sha, rel))
    )
    assert plans == {"Q / X (1/2)": [br.leg_plan_hash(["a"])]}


def _lock(*entries: tuple[str, str]) -> str:
    """A gates.lock.json text: `(id, ci.job)` pairs as step entries, in order, plus one non-step entry of the same job that is not part of its leg."""
    return json.dumps(
        [{"id": gid, "ci": {"kind": "step", "job": job, "step": gid}} for gid, job in entries]
        + [{"id": "check:local", "ci": {"kind": "local-only", "job": "lane-x"}}]
    )


_LOCK_REL = "scripts/ci-runner/gates.lock.json"


def test_lock_leg_ids_is_the_lanes_step_entries_in_lock_order():
    """`shardOfOneLeg` in check-lane-budget.ts: step entries of the lane, lock order, nothing else. Unreadable is None, never an empty leg."""
    text = _lock(("g:b", "lane-x"), ("g:other", "lane-y"), ("g:a", "lane-x"))
    assert br.lock_leg_ids(text, "lane-x") == ["g:b", "g:a"]
    assert br.lock_leg_ids(text, "lane-z") == []
    assert br.lock_leg_ids(None, "lane-x") is None
    assert br.lock_leg_ids("not json", "lane-x") is None
    assert br.lock_leg_ids("{}", "lane-x") is None


def test_job_p90_plans_traces_a_manifestless_lane_by_its_lock_leg_across_a_split():
    """2026-11-22: "Quality / Go" lost check:ci-renet to a new lane, and its whole-job p90 was traced nowhere because quality-go has no shard manifest. Each sample now records the lane's lock leg at its own commit, so a pre-split and a post-split sample name two legs."""
    runs = [{"id": 1, "head_sha": "before"}, {"id": 2, "head_sha": "after"}]
    jobs = [[_plan_job("Q / X", 12.0)], [_plan_job("Q / X", 7.0)]]
    files = {
        ("before", _LOCK_REL): _lock(("g:a", "lane-x"), ("g:heavy", "lane-x")),
        ("after", _LOCK_REL): _lock(("g:a", "lane-x"), ("g:heavy", "lane-y")),
    }
    plans = br.job_p90_plans(runs, jobs, _PLAN_PATTERNS, lambda sha, rel: files.get((sha, rel)))
    assert plans == {
        "Q / X": sorted([br.leg_plan_hash(["g:a", "g:heavy"]), br.leg_plan_hash(["g:a"])])
    }


def _shower(files: dict[tuple[str, str], str]) -> Callable[[str, str], str | None]:
    """`show(sha, rel)` over a fixed `{(sha, rel): text}` map."""
    return lambda sha, rel: files.get((sha, rel))


def test_job_p90_plans_leaves_an_unindexed_name_untraced_when_it_cannot_read_its_leg():
    """The strict side for the shard of one: no lock at the commit, a lock naming no step of the lane, or a manifest at the commit (a sharded lane's job must carry its leg) all leave the name untraced."""
    runs = [{"id": 1, "head_sha": "a"}]
    jobs = [[_plan_job("Q / X")]]
    cases: list[dict[tuple[str, str], str]] = [
        {},
        {("a", _LOCK_REL): _lock(("g:a", "lane-y"))},
        {
            ("a", _LOCK_REL): _lock(("g:a", "lane-x")),
            ("a", ".ci/config/shards/lane-x.json"): _manifest(1, [["g:a"]]),
        },
    ]
    for files in cases:
        plans = br.job_p90_plans(runs, jobs, _PLAN_PATTERNS, _shower(files))
        assert plans == {}, files
    # CONTROL: the same sample with a readable lock leg and no manifest is traced.
    files = {("a", _LOCK_REL): _lock(("g:a", "lane-x"))}
    plans = br.job_p90_plans(runs, jobs, _PLAN_PATTERNS, lambda sha, rel: files.get((sha, rel)))
    assert plans == {"Q / X": [br.leg_plan_hash(["g:a"])]}


def test_today_leg_hashes_takes_a_manifestless_lane_s_leg_from_the_lock(tmp_path):
    lock = tmp_path / _LOCK_REL
    lock.parent.mkdir(parents=True)
    lock.write_text(_lock(("g:a", "lane-x"), ("g:b", "lane-x")), encoding="utf-8")
    patterns = {**_PLAN_PATTERNS, "lane-y": re.compile(r"^Q / Y$")}
    assert br.today_leg_hashes(tmp_path, patterns) == {
        "lane-x": (None, {1: br.leg_plan_hash(["g:a", "g:b"])})
    }
    # CONTROL: a committed manifest wins over the lock, as it does in check-lane-budget.ts.
    shard = tmp_path / ".ci/config/shards/lane-x.json"
    shard.parent.mkdir(parents=True)
    shard.write_text(_manifest(2, [["u:1"], ["u:2"]]), encoding="utf-8")
    assert br.today_leg_hashes(tmp_path, patterns) == {
        "lane-x": (2, {1: br.leg_plan_hash(["u:1"]), 2: br.leg_plan_hash(["u:2"])})
    }


def test_today_leg_hashes_gives_a_manifestless_lane_no_leg_when_the_lock_is_unreadable(tmp_path):
    """Review e9cb3e87.2: an unreadable working-tree lock (the OSError branch) leaves the manifestless lane absent rather than raising."""
    # A lock path that is a directory raises OSError on read_text.
    (tmp_path / _LOCK_REL).mkdir(parents=True)
    assert br.today_leg_hashes(tmp_path, _PLAN_PATTERNS) == {}
    # CONTROL: the same tree with a readable lock names the lane's leg.
    (tmp_path / _LOCK_REL).rmdir()
    (tmp_path / _LOCK_REL).write_text(_lock(("g:a", "lane-x")), encoding="utf-8")
    assert br.today_leg_hashes(tmp_path, _PLAN_PATTERNS) == {
        "lane-x": (None, {1: br.leg_plan_hash(["g:a"])})
    }


def test_prefer_todays_leg_prices_a_split_lane_on_its_post_split_samples():
    """After a split, the unindexed name with enough samples of today's lock leg is priced on those alone; with one, it records only the pre-split hash and the gate sets it aside, which is what the 2026-11-22 hand entry did by hand."""
    today = {"lane-x": (None, {1: "after"})}
    samples = {"Q / X": [("before", 12.6), ("after", 7.0), ("after", 7.5), ("after", 6.8)]}
    p90, plans = br.prefer_todays_leg({"Q / X": 12.6}, samples, set(), today, _PLAN_PATTERNS)
    assert p90 == {"Q / X": br.job_p90([7.0, 7.5, 6.8])}
    assert plans == {"Q / X": ["after"]}
    thin = {"Q / X": [("before", 12.6), ("before", 12.1), ("after", 7.0)]}
    p90, plans = br.prefer_todays_leg({"Q / X": 12.6}, thin, set(), today, _PLAN_PATTERNS)
    assert plans == {"Q / X": ["before"]}
    # CONTROL: a name every sample of which ran today's leg keeps its p90 and names today's hash.
    same = {"Q / X": [("after", 7.0), ("after", 7.4)]}
    p90, plans = br.prefer_todays_leg({"Q / X": 7.4}, same, set(), today, _PLAN_PATTERNS)
    assert (p90, plans) == ({"Q / X": 7.4}, {"Q / X": ["after"]})


def test_merged_job_p90_plans_replaces_a_remeasured_name_and_keeps_the_rest():
    existing = {"Q / X (1/2)": ["old1"], "Q / X (2/2)": ["old2"], "Other": ["k"]}
    merged = br.merged_job_p90_plans(
        existing, ["Q / X (1/2)", "Q / X (2/2)"], {"Q / X (1/2)": ["new1"]}
    )
    # (2/2) was re-measured but could not be traced: its old entry described other samples, so it goes.
    assert merged == {"Other": ["k"], "Q / X (1/2)": ["new1"]}


def test_refresh_lane_durations_writes_job_p90_plans(tmp_path):
    path = tmp_path / "lane-durations.json"
    path.write_text(
        json.dumps(
            {
                "refreshed_at": "2026-01-01T00:00:00Z",
                "concurrency": 20,
                "job_p90_minutes": {"Q / X (1/2)": 9.0, "Kept": 1.0},
                "job_p90_plans": {"Q / X (1/2)": ["stale"], "Kept": ["k"]},
            }
        )
    )
    compute = _fake_compute(
        job_p90_minutes={"Q / X (1/2)": 7.0}, job_p90_plans={"Q / X (1/2)": ["fresh"]}
    )
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    data = json.loads(path.read_text())
    assert data["job_p90_plans"] == {"Kept": ["k"], "Q / X (1/2)": ["fresh"]}


def test_refresh_lane_durations_drops_the_plans_of_a_name_it_can_no_longer_trace(tmp_path):
    """A re-measured name whose samples are now all untraceable must not keep the entry that described the old samples."""
    path = tmp_path / "lane-durations.json"
    path.write_text(
        json.dumps(
            {
                "refreshed_at": "2026-01-01T00:00:00Z",
                "concurrency": 20,
                "job_p90_minutes": {"Q / X (1/2)": 9.0},
                "job_p90_plans": {"Q / X (1/2)": ["stale"]},
            }
        )
    )
    compute = _fake_compute(job_p90_minutes={"Q / X (1/2)": 7.0}, job_p90_plans={})
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    assert "job_p90_plans" not in json.loads(path.read_text())


def test_prune_gate_steps_to_lock_keeps_the_table_and_says_so_when_no_lock_is_there(
    tmp_path, capsys
):
    """Worklist #f0bad09d: a `--lane-durations` path outside a repo left `root` without a lock, and the empty map pruned every entry silently."""
    gate_steps = {"check:a": 5.0, "check:b": 9.5}
    assert br.prune_gate_steps_to_lock(gate_steps, tmp_path) == gate_steps
    assert "kept unpruned (2 entries)" in capsys.readouterr().err


def test_prune_gate_steps_to_lock_still_prunes_against_a_lock_that_names_nothing(tmp_path):
    """CONTROL: a lock that IS there and lists no step gate still prunes; only an absent lock keeps the table."""
    lock = tmp_path / br.GATES_LOCK_REL_PATH
    lock.parent.mkdir(parents=True)
    lock.write_text("[]", encoding="utf-8")
    assert br.prune_gate_steps_to_lock({"check:a": 5.0}, tmp_path) == {}


@pytest.mark.parametrize("body", ["{not json", '{"id": "check:a"}'])
def test_prune_gate_steps_to_lock_keeps_the_table_when_the_lock_is_malformed(
    tmp_path, capsys, body
):
    """Review 48ee821e.1: a lock that exists but does not parse as a list read as an empty map and pruned every entry without a word."""
    lock = tmp_path / br.GATES_LOCK_REL_PATH
    lock.parent.mkdir(parents=True)
    lock.write_text(body, encoding="utf-8")
    gate_steps = {"check:a": 5.0, "check:b": 9.5}
    assert br.prune_gate_steps_to_lock(gate_steps, tmp_path) == gate_steps
    assert "kept unpruned (2 entries)" in capsys.readouterr().err


def test_prune_gate_steps_to_lock_keeps_the_table_when_the_lock_is_not_utf8(tmp_path, capsys):
    """Review a80e54c6.1: bytes that are not UTF-8 raise UnicodeDecodeError (a ValueError, not a JSONDecodeError), which escaped the guard as a traceback."""
    lock = tmp_path / br.GATES_LOCK_REL_PATH
    lock.parent.mkdir(parents=True)
    lock.write_bytes(b"[\xff\xfe]")
    gate_steps = {"check:a": 5.0, "check:b": 9.5}
    assert br.prune_gate_steps_to_lock(gate_steps, tmp_path) == gate_steps
    assert "kept unpruned (2 entries)" in capsys.readouterr().err


def test_fetch_jobs_refuses_a_broken_or_short_page(monkeypatch):
    """A page that is not a jobs document, or is short while total_count names more jobs, is an error and never a complete list (reviews 5c11d902.4, 4cfc4023.2/.3/.5)."""
    monkeypatch.setattr(br.gh_retry, "api_json", lambda _path, **_kw: ["not", "a", "document"])
    with pytest.raises(br.ghx.GhBadOutputError, match="not a jobs document"):
        br.fetch_jobs("o/r", 1)
    monkeypatch.setattr(
        br.gh_retry, "api_json", lambda _path, **_kw: {"total_count": 141, "jobs": [{"id": 1}]}
    )
    with pytest.raises(br.ghx.GhBadOutputError, match="short at 1 of 141"):
        br.fetch_jobs("o/r", 1)


def _mixed_leg_samples() -> dict[str, list[tuple[str, float]]]:
    # 2026-11-01's shape: three samples of today's leg 4 and one 14.8m sample of the retired plan.
    return {
        "Q / X (4/4)": [("today4", 6.2), ("old4", 14.8), ("today4", 4.9), ("today4", 4.9)],
        "Q / X (3/4)": [("old3", 12.6)],
    }


_TODAY = {"lane-x": (4, {3: "today3", 4: "today4"})}


def test_prefer_todays_leg_prices_a_mixed_leg_on_today_s_samples_only():
    """The narrowed p90 is `job_p90`'s, and the evidence the refresh's floor counts is rewritten to the samples it came from (three of today's, not the window's four). CONTROL: a name priced on its full sample keeps its count."""
    counts = {"Q / X (4/4)": 4, "Q / X (3/4)": 1}
    evidence: dict[str, dict[str, float]] = {}
    p90, plans = br.prefer_todays_leg(
        {"Q / X (4/4)": 13.1, "Q / X (3/4)": 12.6},
        _mixed_leg_samples(),
        set(),
        _TODAY,
        _PLAN_PATTERNS,
        counts=counts,
        evidence=evidence,
    )
    assert p90["Q / X (4/4)"] == br.job_p90([6.2, 4.9, 4.9]) == 6.2
    assert plans["Q / X (4/4)"] == ["today4"]
    assert counts == {"Q / X (4/4)": 3, "Q / X (3/4)": 1}
    assert evidence == {"Q / X (4/4)": {"p90": 6.2, "max": 6.2, "n": 3, "set_aside": 0}}
    # CONTROL: a leg none of whose samples ran today's leg keeps its p90 and its retired hash, so check-lane-budget.ts still sets it aside and prints it.
    assert p90["Q / X (3/4)"] == 12.6
    assert plans["Q / X (3/4)"] == ["old3"]


def test_prefer_todays_leg_leaves_untraced_and_single_plan_names_alone():
    samples = {"Q / X (4/4)": [("today4", 6.0), ("today4", 13.0)]}
    p90, plans = br.prefer_todays_leg({"Q / X (4/4)": 12.3}, samples, set(), _TODAY, _PLAN_PATTERNS)
    # CONTROL: one plan only, so nothing is dropped and the slow sample still counts.
    assert p90 == {"Q / X (4/4)": 12.3}
    assert plans == {"Q / X (4/4)": ["today4"]}
    p90, plans = br.prefer_todays_leg(
        {"Q / X (4/4)": 13.1}, _mixed_leg_samples(), {"Q / X (4/4)"}, _TODAY, _PLAN_PATTERNS
    )
    # Untraced is the strict side: the full p90 stays and no entry is written.
    assert p90["Q / X (4/4)"] == 13.1
    assert "Q / X (4/4)" not in plans


def test_prefer_todays_leg_refuses_a_leg_count_that_is_not_today_s():
    samples = {"Q / X (4/5)": [("today4", 6.0), ("old4", 14.0)]}
    p90, _ = br.prefer_todays_leg({"Q / X (4/5)": 13.2}, samples, set(), _TODAY, _PLAN_PATTERNS)
    assert p90 == {"Q / X (4/5)": 13.2}


def test_prefer_todays_leg_sets_aside_a_leg_with_one_run_of_today_s_plan():
    """One run is one runner (MIN_DRIFT_RUNS): one sample of today's leg prices nothing, and the retired samples describe another leg, so the name records only the retired hash and the gate sets it aside."""
    samples = {"Q / X (4/4)": [("today4", 5.0), ("old4", 14.8), ("old4", 13.0)]}
    p90, plans = br.prefer_todays_leg({"Q / X (4/4)": 14.4}, samples, set(), _TODAY, _PLAN_PATTERNS)
    assert p90 == {"Q / X (4/4)": br.job_p90([14.8, 13.0])}
    assert plans == {"Q / X (4/4)": ["old4"]}


def test_prefer_todays_leg_matches_only_the_name_s_own_lane():
    """Another lane's leg 4 with the same hash is not today's leg of this name."""
    today = {"lane-y": (4, {4: "today4"}), "lane-x": (4, {4: "x4"})}
    samples = {"Q / X (4/4)": [("today4", 6.0), ("today4", 5.0), ("old4", 14.8)]}
    p90, _ = br.prefer_todays_leg({"Q / X (4/4)": 13.0}, samples, set(), today, _PLAN_PATTERNS)
    assert p90 == {"Q / X (4/4)": 13.0}


# --------------------------------------------------------------------------- a run whose jobs stay unreadable on a server fault is skipped and named ---------------------------------------------------------------------------


def test_jobs_or_skip_skips_a_502_names_it_and_still_raises_a_401(monkeypatch, capsys):
    def boom(stderr):
        def _fetch(_repo, _run_id):
            raise br.ghx.GhError(["gh", "api"], 1, stderr, br.ghx.FAILURE_FAILED)

        return _fetch

    monkeypatch.setattr(br, "fetch_jobs", boom("gh: Server Error (HTTP 502)"))
    assert br._jobs_or_skip("o/r", 36670172984) is None
    assert "skipped run 36670172984: jobs unreadable after" in capsys.readouterr().err

    monkeypatch.setattr(br, "fetch_jobs", boom("gh: Bad credentials (HTTP 401)"))
    with pytest.raises(br.ghx.GhError):
        br._jobs_or_skip("o/r", 1)

    monkeypatch.setattr(br, "fetch_jobs", lambda _r, _i: [{"id": 1}])
    assert br._jobs_or_skip("o/r", 2) == [{"id": 1}]


def _sample(monkeypatch, pr_jobs, main_jobs):
    """compute_lane_durations over one PR run and one main-push run whose job reads answer `pr_jobs` / `main_jobs` (None is a skipped, unreadable run)."""
    runs = {
        "pull_request": [{"id": 1, "created_at": "2026-09-28T13:19:13Z", "head_branch": "b"}],
        "push": [{"id": 2, "created_at": "2026-09-28T13:19:13Z", "head_branch": "main"}],
    }
    answers = {1: pr_jobs, 2: main_jobs}
    monkeypatch.setattr(br, "fetch_runs", lambda _r, _w, event, *_a, **_k: runs[event])
    monkeypatch.setattr(br, "_jobs_or_skip", lambda _repo, run_id: answers[run_id])
    monkeypatch.setattr(br, "lane_display_patterns", lambda *_a: {})
    monkeypatch.setattr(br, "collect_unit_durations", lambda *_a, **_k: ({}, []))


def test_compute_lane_durations_refuses_when_every_pr_run_is_unreadable(monkeypatch, tmp_path):
    """81670a34.1: the new all-unreadable raise on the PR sample."""
    _sample(monkeypatch, None, [])
    with pytest.raises(br.ghx.GhError, match="every sampled PR run's jobs were unreadable"):
        br.compute_lane_durations(
            root=tmp_path, list_artifacts=lambda *_a: [], download=lambda *_a: b""
        )


def test_compute_lane_durations_refuses_when_every_main_push_run_is_unreadable(
    monkeypatch, tmp_path
):
    """81670a34.2: the same raise on the main-push sample; a readable PR run alone does not excuse it."""
    _sample(monkeypatch, [], None)
    with pytest.raises(br.ghx.GhError, match="every sampled main-push run's jobs were unreadable"):
        br.compute_lane_durations(
            root=tmp_path, list_artifacts=lambda *_a: [], download=lambda *_a: b""
        )


def test_compute_lane_durations_accepts_two_readable_samples(monkeypatch, tmp_path):
    """CONTROL: with both samples readable nothing raises and the PR run read is the one sampled."""
    _sample(monkeypatch, [], [])
    computed = br.compute_lane_durations(
        root=tmp_path, list_artifacts=lambda *_a: [], download=lambda *_a: b""
    )
    assert [r["id"] for r in computed["sampled_runs"]][:1] == [1]


def _fixed_rows(by_run: dict[int, list[float]], variant: str = "ubuntu-24.04") -> list[dict]:
    return [
        {
            "variant": variant,
            "leg": 2,
            "fixed_minutes": f,
            "extra_minutes": None,
            "units": {},
            "run": run,
        }
        for run, vals in by_run.items()
        for f in vals
    ]


# Run 43360983417's ubuntu-24.04 legs against the two ordinary runs (measured 2026-11-14): the pooled p90 was 11.77.
_UBUNTU_RUNS = {
    1: [6.56, 6.31, 5.69, 4.94, 6.36],
    2: [6.02, 10.54, 12.58, 9.69, 14.56],
    3: [4.33, 5.40, 4.96, 5.49, 4.69],
}


def test_a_slow_run_does_not_set_a_variants_fixed_cost():
    out = br.aggregate_variant_costs({"test-e2e-workers": _fixed_rows(_UBUNTU_RUNS)})
    assert out["test-e2e-workers"]["ubuntu-24.04"]["fixedMinutes"] == 6.38


def test_the_slow_run_rule_leaves_a_uniform_sample_a_thin_sample_and_unstamped_rows_alone():
    uniform = {1: [5.0, 6.0, 7.0], 2: [5.5, 6.5, 7.5], 3: [5.2, 6.2, 7.2]}
    pooled = br._percentile([f for vals in uniform.values() for f in vals], 90)
    assert br._without_slow_runs(_fixed_rows(uniform)) == _fixed_rows(uniform)
    out = br.aggregate_variant_costs({"l": _fixed_rows(uniform)})
    assert out["l"]["ubuntu-24.04"]["fixedMinutes"] == round(pooled, 2)
    two_runs = {k: v for k, v in _UBUNTU_RUNS.items() if k != 3}
    assert br._without_slow_runs(_fixed_rows(two_runs)) == _fixed_rows(two_runs)
    unstamped = [{k: v for k, v in r.items() if k != "run"} for r in _fixed_rows(_UBUNTU_RUNS)]
    assert br._without_slow_runs(unstamped) == unstamped


def test_collect_variant_costs_stamps_each_leg_with_its_run_and_skips_a_log_without_spans(
    tmp_path, monkeypatch
):
    shards = tmp_path / ".ci" / "config" / "shards"
    shards.mkdir(parents=True)
    (shards / "test-e2e-workers.json").write_text(
        json.dumps(
            {
                "lane": "test-e2e-workers",
                "of": 8,
                "legs": [{"index": 1, "ids": sorted(_MANIFEST_IDS)}],
            }
        )
    )
    name = "Tests + Infra / E2E Workers (fedora-43, 1/8)"
    good = _job(name, "2026-09-28T13:53:34Z", "2026-09-28T14:07:34Z", job_id=21)
    spanless = _job(name, "2026-09-28T13:53:34Z", "2026-09-28T14:07:34Z", job_id=22)
    logs = {21: _E2E_FIXTURE_LOG, 22: "2026-09-28T13:53:40.1Z setup only, no test lines\n"}
    pats = {"test-e2e-workers": re.compile(r"^Tests \+ Infra / E2E Workers \(.+?, .+?/8\)$")}
    seen: dict[str, list] = {}
    monkeypatch.setattr(br, "aggregate_variant_costs", lambda m: seen.update(m) or {})
    runs: dict[str, int] = {}
    _costs, legs = br.collect_variant_costs(
        "o/r",
        [[spanless], [good]],
        pats,
        tmp_path,
        bucket_titles=_BUCKETS,
        fetch_log=lambda _repo, job_id: logs[job_id],
        runs=runs,
    )
    assert legs == {"test-e2e-workers": 1}
    assert runs == {"test-e2e-workers": 1}
    assert [r["run"] for r in seen["test-e2e-workers"]] == [1]


def test_display_name_pattern_accepts_any_leg_count_after_a_template():
    pattern = br._display_name_pattern(
        "Tests + Infra / E2E Workers (${{ matrix.os-image }}, ${{ matrix.shard }}/9)", False
    )
    assert pattern.match("Tests + Infra / E2E Workers (ubuntu-24.04, 3/8)")
    assert pattern.match("Tests + Infra / E2E Workers (ubuntu-24.04, 3/9)")
    assert not pattern.match("Tests + Infra / E2E Workers (ubuntu-24.04, 3/x)")


def _collect_with_fixed(tmp_path, monkeypatch, fixed_by_run):
    name = "Tests + Infra / E2E Workers (ubuntu-24.04, 1/8)"
    jobs = [
        [_job(name, "2026-09-28T13:53:34Z", "2026-09-28T14:07:34Z", job_id=100 + i)]
        for i in range(len(fixed_by_run))
    ]
    by_id = {100 + i: f for i, f in enumerate(fixed_by_run)}
    monkeypatch.setattr(
        br,
        "e2e_variant_measurement",
        lambda job, _text, _ids, _titles: {
            "variant": "ubuntu-24.04",
            "leg": 1,
            "fixed_minutes": by_id[job["id"]],
            "extra_minutes": None,
            "units": {},
        },
    )
    pats = {"test-e2e-workers": re.compile(r"^Tests \+ Infra / E2E Workers \(.+?, .+?/\d+\)$")}
    variant_runs: dict[str, int] = {}
    br.collect_variant_costs(
        "o/r",
        jobs,
        pats,
        tmp_path,
        bucket_titles={},
        fetch_log=lambda _repo, _job_id: "x\n",
        cache_dir=tmp_path / "cache",
        variant_runs=variant_runs,
    )
    return variant_runs


def test_a_variant_left_with_two_runs_after_the_outlier_drop_counts_two(tmp_path, monkeypatch):
    # 3 runs, one 3x slower than the others: the price comes from 2 runs, below MIN_VARIANT_RUNS.
    counted = _collect_with_fixed(tmp_path, monkeypatch, [5.0, 5.2, 15.0])
    assert counted == {"test-e2e-workers/ubuntu-24.04": 2}
    assert counted["test-e2e-workers/ubuntu-24.04"] < br.MIN_VARIANT_RUNS


def test_a_variant_left_with_three_runs_after_the_outlier_drop_counts_three(tmp_path, monkeypatch):
    counted = _collect_with_fixed(tmp_path, monkeypatch, [5.0, 5.2, 5.1, 15.0])
    assert counted == {"test-e2e-workers/ubuntu-24.04": 3}


def test_unmapped_rows_stay_out_of_the_outlier_judgement_and_are_kept():
    rows = _fixed_rows({1: [5.0, 5.1], 2: [5.2, 5.3], 3: [5.1, 5.0]})
    unmapped = _fixed_rows({br.UNMAPPED_RUN: [30.0, 31.0, 32.0]})
    # Pooled as one pseudo-run, the 30+ rows would be judged an outlier run and dropped; they are not judged.
    assert br._without_slow_runs(rows + unmapped) == rows + unmapped
    # And they do not hide a real outlier run among the mapped ones.
    slow = _fixed_rows({1: [5.0], 2: [5.1], 3: [15.0]})
    assert br._without_slow_runs(slow + unmapped) == _fixed_rows({1: [5.0], 2: [5.1]}) + unmapped


def test_prune_names_to_leg_counts_drops_legs_the_manifest_no_longer_ships(tmp_path):
    shards = tmp_path / ".ci" / "config" / "shards"
    shards.mkdir(parents=True)
    (shards / "test-e2e-workers.json").write_text(
        json.dumps({"lane": "test-e2e-workers", "of": 9, "legs": [{"index": 1, "ids": ["a"]}]})
    )
    pats = {
        "test-e2e-workers": re.compile(r"^Tests \+ Infra / E2E Workers \(.+?, .+?/\d+\)$"),
        "quality-code": re.compile(r"^Quality / Code(?: \([^)]*\))?$"),
    }
    table = {
        "Tests + Infra / E2E Workers (ubuntu-24.04, 1/8)": 1.0,
        "Tests + Infra / E2E Workers (ubuntu-24.04, 1/9)": 2.0,
        "Tests + Infra / E2E Workers (ubuntu-24.04, 10/9)": 3.0,
        "Quality / Code (1)": 4.0,
        "Initialize": 5.0,
    }
    assert br.prune_names_to_leg_counts(table, tmp_path, pats) == {
        "Tests + Infra / E2E Workers (ubuntu-24.04, 1/9)": 2.0,
        "Quality / Code (1)": 4.0,
        "Initialize": 5.0,
    }
    # No manifest for the lane: nothing is judged stale.
    assert br.prune_names_to_leg_counts(table, tmp_path / "none", pats) == table


def _write_workflows(root, jobs):
    """A ci.yml whose `tests` caller reaches a callee workflow with `jobs` (`{job id: (name, step lines)}`)."""
    workflows = root / ".github" / "workflows"
    workflows.mkdir(parents=True, exist_ok=True)
    (workflows / "ci.yml").write_text(
        "name: ci\njobs:\n  tests:\n    name: Tests + Infra\n    uses: ./.github/workflows/ct.yml\n"
    )
    body = "name: ct\njobs:\n"
    for job_id, (name, steps) in jobs.items():
        body += "  %s:\n    name: %s\n    runs-on: ubuntu-24.04\n    steps:\n%s" % (
            job_id,
            name,
            "".join("      %s\n" % step for step in steps),
        )
    (workflows / "ct.yml").write_text(body)


_E2E_JOB_NAME = "E2E Workers (${{ matrix.os-image }}, ${{ matrix.shard }}/9)"
_E2E_LEG_8 = "Tests + Infra / E2E Workers (ubuntu-24.04, 1/8)"
_E2E_LEG_9 = "Tests + Infra / E2E Workers (ubuntu-24.04, 1/9)"


def test_refresh_prunes_a_stale_leg_name_from_both_name_keyed_tables(tmp_path):
    """4f21712d.1: the wiring, not only `prune_names_to_leg_counts`, drops a leg name the manifest no longer ships from `job_p90_minutes` and `job_p90_plans`."""
    _write_workflows(tmp_path, {"test-e2e-workers": (_E2E_JOB_NAME, ["- run: x"])})
    shards = tmp_path / ".ci" / "config" / "shards"
    shards.mkdir(parents=True)
    (shards / "test-e2e-workers.json").write_text(
        json.dumps({"lane": "test-e2e-workers", "of": 9, "legs": [{"index": 1, "ids": ["a"]}]})
    )
    path = _lane_durations_path(tmp_path)
    path.write_text(
        json.dumps(
            {
                "refreshed_at": "2026-01-01T00:00:00Z",
                "concurrency": 20,
                "job_p90_minutes": {_E2E_LEG_8: 9.0, "Kept": 1.0},
                "job_p90_plans": {_E2E_LEG_8: ["old"], "Kept": ["k"]},
            }
        )
    )
    compute = _fake_compute(job_p90_minutes={_E2E_LEG_9: 7.0}, job_p90_plans={_E2E_LEG_9: ["new"]})
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    data = json.loads(path.read_text())
    # Silent control: the current-count leg and an unrelated name survive.
    assert data["job_p90_minutes"] == {_E2E_LEG_9: 7.0, "Kept": 1.0}
    assert data["job_p90_plans"] == {_E2E_LEG_9: ["new"], "Kept": ["k"]}


def test_refresh_keeps_leg_names_unpruned_when_the_workflow_is_missing(tmp_path):
    """CONTROL for 4f21712d.1 and .4: a tree with no workflow prunes nothing."""
    path = _lane_durations_path(tmp_path)
    path.write_text(
        json.dumps(
            {
                "refreshed_at": "2026-01-01T00:00:00Z",
                "concurrency": 20,
                "job_p90_minutes": {_E2E_LEG_8: 9.0},
            }
        )
    )
    compute = _fake_compute(job_p90_minutes={_E2E_LEG_9: 7.0})
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    assert json.loads(path.read_text())["job_p90_minutes"] == {_E2E_LEG_8: 9.0, _E2E_LEG_9: 7.0}


def test_refresh_surfaces_a_workflow_read_failure_other_than_a_missing_file(tmp_path):
    """4f21712d.4: only a missing workflow disables leg pruning; an unreadable one is an error, not a silent skip."""
    workflows = tmp_path / ".github" / "workflows"
    (workflows / "ci.yml").mkdir(parents=True)  # a directory where the file should be
    path = _lane_durations_path(tmp_path)
    path.write_text(json.dumps({"refreshed_at": "2026-01-01T00:00:00Z", "concurrency": 20}))
    compute = _fake_compute(job_p90_minutes={_E2E_LEG_9: 7.0})
    with pytest.raises(IsADirectoryError, match=r"ci\.yml"):
        br.refresh_lane_durations(path, limit=10, compute=compute)


def test_the_lane_level_run_count_excludes_unmapped_rows(tmp_path, monkeypatch):
    """4f21712d.2: a row with no sampled run backs no run, at lane level as at variant level. Every collected leg is mapped, so run index 0 is declared the unmapped marker to reach that branch."""

    def collect(runs):
        jobs = [
            [_job(_E2E_LEG_8, "2026-09-28T13:53:34Z", "2026-09-28T14:07:34Z", job_id=100 + i)]
            for i in range(2)
        ]
        pats = {"test-e2e-workers": re.compile(r"^Tests \+ Infra / E2E Workers \(.+?, .+?/\d+\)$")}
        br.collect_variant_costs(
            "o/r",
            jobs,
            pats,
            tmp_path,
            bucket_titles={},
            fetch_log=lambda _repo, _job_id: "x\n",
            cache_dir=tmp_path / "cache",
            runs=runs,
        )
        return runs

    monkeypatch.setattr(
        br,
        "e2e_variant_measurement",
        lambda _job, _text, _ids, _titles: {
            "variant": "ubuntu-24.04",
            "leg": 1,
            "fixed_minutes": 5.0,
            "extra_minutes": None,
            "units": {},
        },
    )
    assert collect({}) == {"test-e2e-workers": 2}  # control: both runs count
    monkeypatch.setattr(br, "UNMAPPED_RUN", 0)
    assert collect({}) == {"test-e2e-workers": 1}


def test_lane_display_patterns_refuses_two_lanes_that_differ_only_in_the_leg_count(tmp_path):
    """4f21712d.3: `/8` and `/9` compile to one pattern, so the pair is refused with both lane ids instead of attributing a name to the first lane."""
    _write_workflows(
        tmp_path,
        {
            "lane-a": ("Same (${{ matrix.shard }}/8)", ["- run: x"]),
            "lane-b": ("Same (${{ matrix.shard }}/9)", ["- run: x"]),
        },
    )
    with pytest.raises(ValueError, match=r"lane-a.*lane-b"):
        br.lane_display_patterns(tmp_path)


def test_lane_display_patterns_accepts_lanes_with_distinct_stems(tmp_path):
    """CONTROL for 4f21712d.3."""
    _write_workflows(
        tmp_path,
        {
            "lane-a": ("Alpha (${{ matrix.shard }}/8)", ["- run: x"]),
            "lane-b": ("Beta (${{ matrix.shard }}/9)", ["- run: x"]),
        },
    )
    assert sorted(br.lane_display_patterns(tmp_path)) == ["lane-a", "lane-b"]


def _refresh_with_extra(tmp_path, steps, measured_extra):
    _write_workflows(tmp_path, {"test-e2e-workers": (_E2E_JOB_NAME, steps)})
    path = _lane_durations_path(tmp_path)
    prior = {
        "test-e2e-workers": {
            "fedora-43": {"fixedMinutes": 7.22, "legExtraMinutes": {"1": 3.03}, "units": {}}
        }
    }
    path.write_text(
        json.dumps(
            {"refreshed_at": "2026-01-01T00:00:00Z", "concurrency": 20, "variantCosts": prior}
        )
    )
    measured = {"test-e2e-workers": {"fedora-43": {"fixedMinutes": 7.0, "units": {}}}}
    if measured_extra:
        measured["test-e2e-workers"]["fedora-43"]["legExtraMinutes"] = {"1": 3.5}
    compute = _fake_compute(variant_costs=measured, variant_legs={"test-e2e-workers": 3})
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    return json.loads(path.read_text())["variantCosts"]["test-e2e-workers"]["fedora-43"]


@pytest.mark.parametrize("measured_extra", [False, True])
def test_refresh_drops_a_leg_extra_for_a_job_that_passes_no_also(tmp_path, measured_extra):
    """#cbc3511e: the extra is dropped whether it is the committed one kept unmeasured or a pre-split run measured it again."""
    cost = _refresh_with_extra(tmp_path, ["- run: runner --shard 1/9"], measured_extra)
    assert "legExtraMinutes" not in cost
    assert cost["fixedMinutes"] == 7.0


def test_refresh_keeps_a_leg_extra_for_a_job_that_still_passes_also(tmp_path):
    """CONTROL for #cbc3511e: a job that passes `--also` keeps its extra, the prior value when unmeasured and the measured one otherwise."""
    steps = ["- run: runner --shard 1/9 --also a.ts"]
    assert _refresh_with_extra(tmp_path, steps, False)["legExtraMinutes"] == {"1": 3.03}
    assert _refresh_with_extra(tmp_path, steps, True)["legExtraMinutes"] == {"1": 3.5}


def test_lanes_passing_also_ignores_a_comment_that_names_the_flag(tmp_path):
    _write_workflows(
        tmp_path,
        {
            "with-also": ("A", ["- run: r --also x.ts"]),
            "comment-only": ("B", ["# the old --also suites left", "- run: r"]),
        },
    )
    assert br.lanes_passing_also(tmp_path) == {"with-also": True, "comment-only": False}


@pytest.mark.parametrize(
    "line",
    ["- run: r # --also x", "- run: r  #--also x", "- run: r", "- run: echo it's ok # --also x"],
)
def test_lanes_passing_also_ignores_a_trailing_comment_that_names_the_flag(tmp_path, line):
    """3cd51aae.2: a `#` after whitespace starts a comment, so the job passes no --also."""
    _write_workflows(tmp_path, {"job": ("A", [line])})
    assert br.lanes_passing_also(tmp_path) == {"job": False}


def test_lanes_passing_also_keeps_a_flag_before_a_comment_and_a_quoted_hash(tmp_path):
    """CONTROL for 3cd51aae.2: the flag before a comment, and a `#` inside quotes or glued to a word, still count."""
    _write_workflows(
        tmp_path,
        {
            "before": ("A", ["- run: r --also x # why"]),
            "quoted": ("B", ["- run: r 'a # b' --also x"]),
            "glued": ("C", ["- run: r a#b --also x"]),
            # 2c7b1a1f.1: a quote right after a flow indicator opens a span, so its ` #` hides nothing.
            "flow": ("D", ['- run: ["r # x --also", "y"]']),
            # Regression rows, not controls (reviews 4d768d72.2, .3): flow-map's quote follows a space, and flow-brace and flow-comma pass under the old unconditional rule too. The controls that fail without the flow-depth rule are the plain-scalar test below (`a,'x`) and the glued-colon test (`a:[`).
            "flow-map": ("E", ["- run: {a: 'r # --also'}"]),
            "flow-brace": ("F", ["- run: {'r # --also': 1}"]),
            "flow-comma": ("G", ["- run: [a,'r # --also']"]),
        },
    )
    assert br.lanes_passing_also(tmp_path) == {
        "before": True,
        "quoted": True,
        "glued": True,
        "flow": True,
        "flow-map": True,
        "flow-brace": True,
        "flow-comma": True,
    }


def test_lanes_passing_also_a_colon_glued_into_a_plain_scalar_opens_no_flow(tmp_path):
    """4d768d72.4: `a:[` is a plain scalar, not a value start, so the `,'` after it opens no quote and the trailing comment naming the flag stays a comment."""
    _write_workflows(tmp_path, {"job": ("A", ["- run: echo a:[b,'x # --also"])})
    assert br.lanes_passing_also(tmp_path) == {"job": False}


def test_lanes_passing_also_a_quote_after_a_comma_in_a_plain_scalar_hides_no_comment(tmp_path):
    """d4f29b8f.1: outside a flow collection a `,` opens no quote, so the trailing comment naming the flag is still a comment."""
    _write_workflows(tmp_path, {"job": ("A", ["- run: echo a,'x # --also"])})
    assert br.lanes_passing_also(tmp_path) == {"job": False}


def test_drop_stale_leg_extras_keeps_a_lane_whose_job_the_workflow_does_not_name():
    """3cd51aae.1: a `passes_also` that lacks the lane's job leaves its extras alone, with no note."""
    costs = {
        "test-e2e-workers": {"fedora-43": {"fixedMinutes": 7.0, "legExtraMinutes": {"1": 3.0}}}
    }
    out, notes = br.drop_stale_leg_extras(costs, {"some-other-job": False})
    assert out == costs
    assert notes == []


def test_refresh_keeps_a_leg_extra_when_ci_yml_is_missing(tmp_path):
    """3cd51aae.1: no ci.yml gives `passes_also` {}, and the refresh keeps the committed extra."""
    path = _lane_durations_path(tmp_path)
    prior = {
        "test-e2e-workers": {
            "fedora-43": {"fixedMinutes": 7.22, "legExtraMinutes": {"1": 3.03}, "units": {}}
        }
    }
    path.write_text(
        json.dumps(
            {"refreshed_at": "2026-01-01T00:00:00Z", "concurrency": 20, "variantCosts": prior}
        )
    )
    measured = {"test-e2e-workers": {"fedora-43": {"fixedMinutes": 7.0, "units": {}}}}
    compute = _fake_compute(variant_costs=measured, variant_legs={"test-e2e-workers": 3})
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    cost = json.loads(path.read_text())["variantCosts"]["test-e2e-workers"]["fedora-43"]
    assert cost["legExtraMinutes"] == {"1": 3.03}


# --------------------------------------------------------------------------- job_p90_minutes: the nearest-rank p90 and its sample floor (operator ruling 2026-11-21 "Fix the gate's math") ---------------------------------------------------------------------------

# E2E Workers (opensuse-16.0, 9/11) as ci-trace.py --history read it on 2026-11-21: 9m06s, 9m47s, 8m33s, 18m57s (run 44698709463), 8m15s.
_OPENSUSE_9_OF_11 = [9.1, 9.78, 8.55, 18.95, 8.25]


def test_job_p90_sets_aside_one_outlier_among_ten_normal_runs():
    """FIRES-if-unfixed: ten 8-10 m runs and one 19 m run priced a leg over the 12 m budget, because the linear p90 of a small sample leans on its max. CONTROL: the old estimator on the incident's own five samples is over budget, which is the verdict this fixes."""
    walls = [8.0, 8.2, 8.5, 8.8, 9.0, 9.2, 9.4, 9.6, 9.8, 10.0, 18.95]
    p90 = br.job_p90(walls)
    assert p90 is not None
    assert p90 < br.PER_LEG_BUDGET_MINUTES
    assert p90 == 10.0
    assert br._percentile(_OPENSUSE_9_OF_11, 90) > br.PER_LEG_BUDGET_MINUTES


def test_job_p90_keeps_a_lane_consistently_over_budget_over_budget():
    """The verdict stays honest: a leg at 13 m in most runs is still over the 12 m budget, at the floor and at the full window."""
    eleven = [9.0, 9.5, 10.0] + [13.0] * 8
    p90 = br.job_p90(eleven)
    assert p90 is not None
    assert p90 > br.PER_LEG_BUDGET_MINUTES
    # And below the rank floor, where the outlier rule applies: 13 m in six of eight runs is the median, never an outlier.
    eight = br.job_p90([9.0, 9.5] + [13.0] * 6)
    assert eight is not None
    assert eight > br.PER_LEG_BUDGET_MINUTES
    twenty = br.job_p90([9.0] * 6 + [13.0] * 14)
    assert twenty is not None
    assert twenty > br.PER_LEG_BUDGET_MINUTES


def test_job_p90_below_the_rank_floor_sets_aside_one_named_outlier_and_no_more():
    """FIRES-if-unfixed, on the live sample: the 14-day window held 8 PR runs on 2026-11-21, so the rank rule alone (which is the max below `JOB_P90_MIN_SAMPLES`) priced opensuse 9/11 at its one 19 m run. Below the floor the slowest sample is set aside only when it is over `JOB_P90_OUTLIER_FACTOR` times the median of the others, and one sample at most.
    CONTROLS: a second slow run stays and sets the p90 (two in eight is no tail); a slowest sample under the factor stays; under `MIN_VARIANT_RUNS` samples there is no majority to be an outlier against."""
    assert br.JOB_P90_MIN_SAMPLES == 10
    assert br.JOB_P90_OUTLIER_FACTOR == 1.5
    assert br.job_p90(_OPENSUSE_9_OF_11) == 9.8
    assert br.job_p90_stats(_OPENSUSE_9_OF_11) == {"p90": 9.8, "max": 18.9, "n": 5, "set_aside": 1}
    assert br.job_p90([8.0] * 6 + [19.0, 19.0]) == 19.0
    assert br.job_p90([8.0] * 7 + [11.9]) == 11.9
    assert br.job_p90([8.0, 19.0]) == 19.0
    assert br.job_p90([]) is None
    assert br.job_p90([None, None]) is None
    # The rank is integer arithmetic: 0.9 * 70 is 63.00000000000001 in floating point, and a ceil of it would read the 64th value.
    assert br.job_p90([float(i) for i in range(1, 71)]) == 63.0


def _leg_job(name: str, minutes: float) -> dict[str, Any]:
    whole, frac = divmod(round(minutes * 60), 60)
    return {
        "name": name,
        "conclusion": "success",
        "started_at": "2026-11-20T00:00:00Z",
        "completed_at": "2026-11-20T00:%02d:%02dZ" % (whole, frac),
    }


def test_compute_lane_durations_prices_job_p90_on_the_wide_window(tmp_path, monkeypatch):
    """The refresh reads up to `JOB_P90_SAMPLE_LIMIT` runs for job p90s while every other table keeps the `limit` sample, and records how many runs measured each name. CONTROL: `compute_for_check`, which never reads job p90s, asks for `limit` runs only."""
    root = _write_fixture_workflows(tmp_path)
    name = "Tests + Infra / E2E K8s Ceph"
    walls = [8.0, 8.2, 8.5, 8.8, 9.0, 9.2, 9.4, 9.6, 9.8, 10.0, 18.95]
    runs = [
        {"id": i + 1, "created_at": "2026-11-20T00:%02d:00Z" % (59 - i)} for i in range(len(walls))
    ]
    asked: list[int] = []

    def fake_fetch_runs(_repo, _workflow, event, _branch, _status, limit):
        if event != "pull_request":
            return []
        asked.append(limit)
        return runs[:limit]

    monkeypatch.setattr(br, "fetch_runs", fake_fetch_runs)
    monkeypatch.setattr(br, "fetch_jobs", lambda _repo, run_id: [_leg_job(name, walls[run_id - 1])])
    kwargs: dict[str, Any] = {
        "root": root,
        "list_artifacts": lambda *_a: [],
        "download": lambda *_a: b"",
    }
    computed = br.compute_lane_durations(limit=10, **kwargs)
    assert asked == [br.JOB_P90_SAMPLE_LIMIT]
    assert computed["job_p90_minutes"][name] == 10.0
    assert computed["measured_runs"]["job_p90_minutes"][name] == 11
    assert len(computed["sampled_runs"]) == 10
    assert len(computed["job_p90_sampled_runs"]) == 11
    asked.clear()
    br.compute_for_check(limit=10, **kwargs)
    assert asked == [10]


def _job_p90_compute(value: float, runs: int, max_minutes: float | None = None, set_aside: int = 0):
    name = "Tests + Infra / E2E Workers (opensuse-16.0, 9/11)"
    stats = {"p90": value, "max": max_minutes or value, "n": runs, "set_aside": set_aside}
    return name, _fake_compute(
        job_p90_minutes={name: value},
        measured_runs={"job_p90_minutes": {name: runs}},
        job_p90_stats={name: stats},
    )


def test_a_committed_job_p90_moves_only_on_the_sample_floor(tmp_path, capsys):
    """A committed job p90 is rewritten on `MIN_VARIANT_RUNS` runs (the floor the outlier rule needs a majority for) and kept, named, on fewer. CONTROL: a name new to the table is written from one run, since no row is an UNCHECKED leg."""
    path = tmp_path / "lane-durations.json"
    name, thin = _job_p90_compute(9.8, br.MIN_VARIANT_RUNS - 1)
    committed = {"refreshed_at": None, "concurrency": 20, "job_p90_minutes": {name: 16.8}}
    path.write_text(json.dumps(committed))
    assert br.refresh_lane_durations(path, limit=10, compute=thin) == 0
    assert json.loads(path.read_text())["job_p90_minutes"][name] == 16.8
    err = capsys.readouterr().err
    assert "1 job_p90_minutes entr(ies) measured by fewer than 3 sampled run(s) KEEP" in err
    path.write_text(json.dumps(committed))
    _, enough = _job_p90_compute(9.8, br.MIN_VARIANT_RUNS)
    assert br.refresh_lane_durations(path, limit=10, compute=enough) == 0
    assert json.loads(path.read_text())["job_p90_minutes"][name] == 9.8
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20}))
    _, one = _job_p90_compute(9.8, 1)
    assert br.refresh_lane_durations(path, limit=10, compute=one) == 0
    assert json.loads(path.read_text())["job_p90_minutes"][name] == 9.8


def test_a_refresh_names_the_p90_rule_and_each_over_budget_tail_it_set_aside(tmp_path, capsys):
    """The outlier rule is stated, never silent: the refresh prints the estimator and its floor, and names every leg whose p90 sits under the budget while a set-aside sample sat over it. CONTROL: a leg whose max is within budget is not named."""
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20}))
    name, compute = _job_p90_compute(9.8, 8, max_minutes=18.95, set_aside=1)
    assert br.refresh_lane_durations(path, limit=10, compute=compute) == 0
    err = capsys.readouterr().err
    assert "nearest-rank p90" in err
    assert "over 1.5x the median of the others" in err
    assert "%s = 9.8 from 8 sample(s), the slowest 1 set aside (max 18.9" % name in err
    path.write_text(json.dumps({"refreshed_at": None, "concurrency": 20}))
    _, calm = _job_p90_compute(9.8, 11, max_minutes=10.4, set_aside=1)
    assert br.refresh_lane_durations(path, limit=10, compute=calm) == 0
    assert "set aside (max" not in capsys.readouterr().err


# --------------------------------------------------------------------------- traced_leg_samples: an unparseable manifest (e9cb3e87.1)


def _unindexed_job(name: str = "Quality / Go") -> dict[str, Any]:
    return {
        "name": name,
        "conclusion": "success",
        "started_at": "2026-11-20T10:00:00Z",
        "completed_at": "2026-11-20T10:10:00Z",
    }


def _trace_unindexed(manifest_text: str | None) -> tuple[dict[str, Any], set[str]]:
    lock = json.dumps([{"id": "g1", "ci": {"kind": "step", "job": "quality-go"}}])

    def show(_sha: str, rel: str) -> str | None:
        return lock if rel == br.GATES_LOCK_REL_PATH else manifest_text

    return br.traced_leg_samples(
        [{"head_sha": "a" * 40}],
        [[_unindexed_job()]],
        {"quality-go": re.compile(r"^Quality / Go")},
        show,
    )


def test_an_unindexed_sample_with_an_unparseable_manifest_stays_untraced() -> None:
    out, untraced = _trace_unindexed("{not json")
    assert out == {}
    assert untraced == {"Quality / Go"}


def test_control_an_unindexed_sample_with_no_manifest_traces_to_the_lock_leg() -> None:
    out, untraced = _trace_unindexed(None)
    assert untraced == set()
    assert out == {"Quality / Go": [(br.leg_plan_hash(["g1"]), 10.0)]}


# --------------------------------------------------------------------------- LG10: an upstream outage is named as one, a real failure is not ---------------------------------------------------------------------------


def _check_raises(monkeypatch, exc):
    def _boom(*_a, **_k):
        raise exc

    monkeypatch.setattr(br, "check_lane_durations", _boom)


@pytest.mark.parametrize(
    ("stderr", "failure"),
    [
        ("gh: Server Error (HTTP 502)", br.ghx.FAILURE_FAILED),
        ("gh: Service Unavailable (HTTP 503)", br.ghx.FAILURE_FAILED),
        ("timed out after 60s", br.ghx.FAILURE_TIMED_OUT),
        ("API rate limit exceeded", br.ghx.FAILURE_RATE_LIMITED),
        ("every sampled PR run's jobs were %s" % br.UNREADABLE_MARK, br.ghx.FAILURE_FAILED),
    ],
)
def test_a_github_outage_prints_the_outage_verdict_and_stays_red(
    monkeypatch, capsys, stderr, failure
):
    _check_raises(monkeypatch, br.ghx.GhError(["gh", "api"], 1, stderr, failure))
    assert br.main(["--check"]) == 1
    err = capsys.readouterr().err
    assert "UPSTREAM REACHABILITY FAILURE" in err
    assert "not a drifted budget" in err


@pytest.mark.parametrize("stderr", ["gh: Bad credentials (HTTP 401)", "gh: Not Found (HTTP 404)"])
def test_a_definite_gh_answer_is_not_an_outage(monkeypatch, capsys, stderr):
    """Control: a 4xx is GitHub answering, so it prints as the failure it is."""
    _check_raises(monkeypatch, br.ghx.GhError(["gh", "api"], 1, stderr, br.ghx.FAILURE_FAILED))
    assert br.main(["--check"]) == 1
    assert "UPSTREAM REACHABILITY FAILURE" not in capsys.readouterr().err


def test_a_bad_document_is_not_an_outage(monkeypatch, capsys):
    _check_raises(
        monkeypatch,
        br.ghx.GhBadOutputError(
            ["gh", "api"], 0, "Extra data (HTTP 502 text)", br.ghx.FAILURE_FAILED
        ),
    )
    assert br.main(["--check"]) == 1
    assert "UPSTREAM REACHABILITY FAILURE" not in capsys.readouterr().err
