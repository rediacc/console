"""`pytest_slow_ratchet`: a test over 10 s fails unless the allowlist lists it with a reason.

The fixtures write junit files in pytest's own shape, so the 11 s test is a recorded duration rather than a sleep: a test that slept 11 s would itself be the thing this ratchet refuses.
"""

import json
import pathlib
import sys
import threading

import pytest

from rediacc_ci.policy_paths import policy_path
from rediacc_ci.quality import pytest_phase_timing as plugin
from rediacc_ci.quality import pytest_slow_quiet as quiet
from rediacc_ci.quality import pytest_slow_ratchet as ratchet


@pytest.fixture(autouse=True)
def _off_a_hosted_runner(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests judge by the plain threshold, wherever they run: a hosted runner has a wider one (HOSTED_SLACK)."""
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)


def _junit(
    path: pathlib.Path, times: dict[str, float], skipped: tuple[str, ...] = ()
) -> pathlib.Path:
    cases = []
    for name, seconds in times.items():
        body = "<skipped/>" if name in skipped else ""
        cases.append(
            '<testcase classname="pkg.test_mod" name="%s" time="%s">%s</testcase>'
            % (name, seconds, body)
        )
    path.write_text(
        '<?xml version="1.0"?><testsuites><testsuite name="pytest">%s</testsuite></testsuites>'
        % "".join(cases),
        encoding="utf-8",
    )
    return path


def _allow(path: pathlib.Path, entries: list[dict]) -> pathlib.Path:
    path.write_text(json.dumps({"entries": entries}), encoding="utf-8")
    return path


def _run(tmp_path, capsys, junits, entries, *extra):
    allow = _allow(tmp_path / "allow.json", entries)
    argv = [a for j in junits for a in ("--junit", str(j))]
    rc = ratchet.main([*argv, "--allow", str(allow), *extra])
    return rc, capsys.readouterr()


def test_a_test_over_ten_seconds_fails_the_check(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_fast": 0.2, "test_slept_eleven": 11.0})
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "pkg.test_mod::test_slept_eleven took 11.0 s" in out.err
    assert "::finding::pytest-slow:pkg.test_mod::test_slept_eleven" in out.err
    assert "test_fast" not in out.err


def test_control_a_test_at_exactly_ten_seconds_passes(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_edge": 10.0, "test_fast": 0.1})
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 0, out.err


def test_control_the_same_slow_test_passes_once_listed_with_a_reason(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_slept_eleven": 11.0})
    entry = {"test": "pkg.test_mod::test_slept_eleven", "reason": "drives a real build"}
    rc, out = _run(tmp_path, capsys, [junit], [entry])
    assert rc == 0, out.err


def test_an_entry_without_a_reason_does_not_admit_the_test(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_slept_eleven": 11.0})
    rc, out = _run(
        tmp_path, capsys, [junit], [{"test": "pkg.test_mod::test_slept_eleven", "reason": "  "}]
    )
    assert rc == 1
    assert "carries no reason" in out.err
    assert "::finding::pytest-slow:pkg.test_mod::test_slept_eleven" in out.err


def test_the_median_of_three_runs_is_judged_not_the_worst(tmp_path, capsys):
    runs = [
        _junit(tmp_path / ("r%d.xml" % i), {"test_noisy": t})
        for i, t in enumerate((4.0, 4.5, 30.0))
    ]
    rc, out = _run(tmp_path, capsys, runs, [])
    assert rc == 0, out.err
    slow = [
        _junit(tmp_path / ("s%d.xml" % i), {"test_noisy": t})
        for i, t in enumerate((12.0, 11.0, 3.0))
    ]
    rc, out = _run(tmp_path, capsys, slow, [])
    assert rc == 1
    assert "test_noisy took 11.0 s" in out.err


def test_a_stale_entry_is_reported_and_fails_only_when_strict(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_now_fast": 0.3})
    entry = {"test": "pkg.test_mod::test_now_fast", "reason": "was slow"}
    rc, out = _run(tmp_path, capsys, [junit], [entry])
    assert rc == 0
    assert "now runs under 10 s; drop the entry" in out.err
    rc, out = _run(tmp_path, capsys, [junit], [entry], "--strict-stale")
    assert rc == 1
    assert "::finding::pytest-slow-stale:pkg.test_mod::test_now_fast" in out.err


def test_a_skipped_slow_test_is_not_judged(tmp_path, capsys):
    junit = _junit(
        tmp_path / "j.xml", {"test_skipped": 99.0, "test_ok": 0.1}, skipped=("test_skipped",)
    )
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 0, out.err


@pytest.mark.parametrize(
    "content", [None, "<not xml", '<testsuites><testsuite name="x"/></testsuites>']
)
def test_no_readable_test_case_is_no_verdict_not_a_pass(tmp_path, capsys, content):
    junit = tmp_path / "j.xml"
    if content is not None:
        junit.write_text(content, encoding="utf-8")
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 2
    assert "no verdict" in out.err


def test_the_real_allowlist_is_well_formed_and_every_entry_has_a_reason():
    allow = policy_path(ratchet.ALLOW_NAME)
    allowed, problems = ratchet.read_allow(allow)
    assert not problems, problems
    assert allowed, "an empty allowlist would make the baseline claim nothing"
    assert all(reason.strip() for reason in allowed.values())


def _tree(tmp_path: pathlib.Path) -> pathlib.Path:
    for rel in (".ci/pkg/tests/test_hidden.py", "pkg/test_mod.py"):
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / rel).write_text("", encoding="utf-8")
    return tmp_path


@pytest.mark.parametrize(
    ("node", "nodeid"),
    [
        (".ci.pkg.tests.test_hidden::test_a[x/y z]", ".ci/pkg/tests/test_hidden.py::test_a[x/y z]"),
        ("pkg.test_mod.TestCls::test_b", "pkg/test_mod.py::TestCls::test_b"),
        ("pkg.test_mod::test_c", "pkg/test_mod.py::test_c"),
    ],
)
def test_a_junit_node_maps_to_the_pytest_node_id_of_its_file(tmp_path, node, nodeid):
    assert ratchet.nodeid_of(node, _tree(tmp_path)) == nodeid


def test_control_a_node_with_no_file_under_the_root_maps_to_nothing(tmp_path):
    assert ratchet.nodeid_of("pkg.test_gone::test_c", _tree(tmp_path)) is None


def test_the_confirm_candidates_are_the_unlisted_slow_tests_with_a_file(tmp_path):
    root = _tree(tmp_path)
    junit = _junit(tmp_path / "j.xml", {"test_slow": 11.0, "test_listed": 12.0, "test_fast": 2.0})
    allow = _allow(
        tmp_path / "allow.json", [{"test": "pkg.test_mod::test_listed", "reason": "real build"}]
    )
    assert ratchet.confirm_candidates(junit, root, allow) == ["pkg/test_mod.py::test_slow"]
    (root / "pkg" / "test_mod.py").unlink()
    assert ratchet.confirm_candidates(junit, root, allow) == []


# A module-scoped fixture's setup lands on the first test of its module in junit; the phase file beside the junit separates it.
HEAVY_FIRST = {"setup": 14.0, "call": 2.9, "teardown": 0.0, "shared_setup": 13.0}


def _phases(junit: pathlib.Path, tests: dict[str, dict]) -> pathlib.Path:
    path = ratchet.phases_path(junit)
    doc = {"version": 1, "tests": {"pkg.test_mod::%s" % n: dict(p) for n, p in tests.items()}}
    path.write_text(json.dumps(doc), encoding="utf-8")
    return path


def test_the_phase_file_sits_beside_its_junit(tmp_path):
    assert ratchet.phases_path(tmp_path / "junit.xml") == tmp_path / "junit.phases.json"


def test_a_fixture_heavy_first_test_with_a_fast_call_passes(tmp_path, capsys):
    """THE BEHAVIOUR: junit reads 16.9 s, 13 s of it the module fixture's setup; the test's own time is 1 + 2.9 s. Judged on junit time alone it failed."""
    junit = _junit(tmp_path / "j.xml", {"test_first": 16.9, "test_second": 0.2})
    _phases(junit, {"test_first": HEAVY_FIRST})
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 0, out.err
    assert "1 test(s) in" in out.out, "test_second has no phase entry and is named as such"
    assert (
        "info: pkg.test_mod spent 13.0 s in shared (module, class or session) fixture setup"
        in out.out
    )


def test_control_a_genuinely_slow_call_still_fails(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_slow_call": 11.2})
    _phases(
        junit,
        {"test_slow_call": {"setup": 0.1, "call": 11.0, "teardown": 0.1, "shared_setup": 0.0}},
    )
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "pkg.test_mod::test_slow_call took 11.2 s" in out.err


def test_control_a_slow_function_scoped_setup_stays_the_tests_own(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_own_fixture": 11.5})
    _phases(
        junit,
        {"test_own_fixture": {"setup": 11.0, "call": 0.5, "teardown": 0.0, "shared_setup": 0.0}},
    )
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "test_own_fixture took 11.5 s" in out.err


def test_an_unmeasured_shared_setup_is_charged_to_the_test(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_first": 16.9})
    _phases(junit, {"test_first": {**HEAVY_FIRST, "shared_setup": None}})
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "test_first took 16.9 s" in out.err


@pytest.mark.parametrize("content", [None, "{not json", '{"version": 1}'])
def test_no_usable_phase_file_falls_back_to_junit_time_and_says_so(tmp_path, capsys, content):
    junit = _junit(tmp_path / "j.xml", {"test_first": 16.9})
    if content is not None:
        ratchet.phases_path(junit).write_text(content, encoding="utf-8")
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1, "a missing measurement must not pass the test"
    assert "test_first took 16.9 s" in out.err
    assert "note:" in out.out
    assert "judged on their junit time" in out.out


def test_a_case_missing_from_its_phase_file_is_judged_on_junit_time_and_counted(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_first": 16.9, "test_unphased": 12.0})
    _phases(junit, {"test_first": HEAVY_FIRST})
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "test_unphased took 12.0 s" in out.err
    assert "1 test(s) in %s have no entry" % junit in out.out


def test_the_median_is_taken_over_own_times_across_runs(tmp_path, capsys):
    """Each run's own time joins the median: the parallel run's junit-only 16.9 s is outvoted by two phased re-times."""
    runs = [_junit(tmp_path / ("r%d.xml" % i), {"test_first": 16.9}) for i in range(3)]
    for run in runs[1:]:
        _phases(run, {"test_first": HEAVY_FIRST})
    rc, out = _run(tmp_path, capsys, runs, [])
    assert rc == 0, out.err
    assert "no phase file at %s" % ratchet.phases_path(runs[0]) in out.out


def test_the_confirm_candidates_skip_a_test_whose_own_time_is_fast(tmp_path):
    root = _tree(tmp_path)
    junit = _junit(tmp_path / "j.xml", {"test_first": 16.9, "test_slow": 11.0})
    _phases(junit, {"test_first": HEAVY_FIRST, "test_slow": {"setup": 0.0, "call": 11.0}})
    allow = _allow(tmp_path / "allow.json", [])
    assert ratchet.confirm_candidates(junit, root, allow) == ["pkg/test_mod.py::test_slow"]


def test_a_slow_own_teardown_is_judged_as_the_tests_own(tmp_path, capsys):
    """Finding 7d7ecd77.1: a function-scoped fixture's own 12 s teardown is the test's time."""
    junit = _junit(tmp_path / "j.xml", {"test_td": 12.2})
    _phases(
        junit,
        {
            "test_td": {
                "setup": 0.1,
                "call": 0.1,
                "teardown": 12.0,
                "shared_setup": 0.0,
                "shared_teardown": 0.0,
            }
        },
    )
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "pkg.test_mod::test_td took 12.2 s" in out.err


def test_control_a_module_fixtures_teardown_on_the_last_test_is_not_its_own(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_last": 12.2})
    _phases(
        junit,
        {
            "test_last": {
                "setup": 0.1,
                "call": 0.1,
                "teardown": 12.0,
                "shared_setup": 0.0,
                "shared_teardown": 11.9,
            }
        },
    )
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 0, out.err


def test_control_an_unmeasured_shared_teardown_is_charged_to_the_test(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_last": 12.2})
    _phases(junit, {"test_last": {"setup": 0.1, "call": 0.1, "teardown": 12.0}})
    rc, _out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1


def test_a_malformed_phase_entry_is_named_malformed_not_missing(tmp_path, capsys):
    """Finding 7d7ecd77.4: the entry exists but holds no usable number, so the note must not say it has no entry."""
    junit = _junit(tmp_path / "j.xml", {"test_bad": 1.0})
    _phases(junit, {"test_bad": {"setup": "x", "call": 1.0}})
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 0
    assert "malformed entry" in out.out
    assert "have no entry" not in out.out


def test_control_a_missing_phase_entry_is_still_named_missing(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_bad": 1.0, "test_other": 1.0})
    _phases(junit, {"test_other": {"setup": 0.0, "call": 1.0}})
    _rc, out = _run(tmp_path, capsys, [junit], [])
    assert "have no entry" in out.out
    assert "malformed" not in out.out


def test_the_shared_report_groups_by_classname_including_the_class_part():
    """Finding 7d7ecd77.3: the rows are per junit classname, which carries a test class, as the docstring says."""
    rows = ratchet.shared_by_file({"t.test_heavy.TestSlow::a": 3.0, "t.test_heavy::b": 2.0})
    assert rows == [("t.test_heavy.TestSlow", 3.0), ("t.test_heavy", 2.0)]


def _phased_run(path: pathlib.Path, own: float) -> pathlib.Path:
    junit = _junit(path, {"test_retimed": own})
    _phases(
        junit,
        {"test_retimed": {"setup": 0.0, "call": own, "teardown": 0.0, "shared_setup": 0.0}},
    )
    return junit


def test_a_re_timed_test_is_judged_on_its_fastest_re_time_without_the_parallel_run(
    tmp_path, capsys
):
    """THE BEHAVIOUR: the parallel run read the test over the threshold, which is why it was re-timed, so it gets no vote; of the re-times 12.3 s and 5.4 s, the fastest is judged. All three as `--junit` runs, the median is 12.3 s and fails."""
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    retimes = [_phased_run(tmp_path / "c1.xml", 12.3), _phased_run(tmp_path / "c2.xml", 5.4)]
    confirm = [a for j in retimes for a in ("--confirm", str(j))]
    rc, out = _run(tmp_path, capsys, [parallel], [], *confirm)
    assert rc == 0, out.err
    assert "judged over 3 run(s)" in out.out
    rc, out = _run(tmp_path, capsys, [parallel, *retimes], [])
    assert rc == 1
    assert "test_retimed took 12.3 s" in out.err


def test_control_a_test_slow_in_every_re_time_still_fails(tmp_path, capsys):
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    retimes = [_phased_run(tmp_path / "c1.xml", 12.3), _phased_run(tmp_path / "c2.xml", 10.6)]
    confirm = [a for j in retimes for a in ("--confirm", str(j))]
    rc, out = _run(tmp_path, capsys, [parallel], [], *confirm)
    assert rc == 1
    assert "test_retimed took 10.6 s" in out.err


def test_control_a_re_time_that_wrote_no_junit_leaves_the_parallel_time_standing(tmp_path, capsys):
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    rc, out = _run(tmp_path, capsys, [parallel], [], "--confirm", str(tmp_path / "absent.xml"))
    assert rc == 1
    assert "test_retimed took 33.5 s" in out.err


def test_a_group_suffix_is_dropped_but_an_at_sign_inside_a_parameter_id_is_kept():
    """Finding d07fb269.1: `test_x[a@1]` and `test_x[a@2]` are two tests, `test_x[a]@grp` is one test in an xdist group."""
    assert ratchet.strip_group("test_x[a@1]") == "test_x[a@1]"
    assert ratchet.strip_group("test_x[a@2]") == "test_x[a@2]"
    assert ratchet.strip_group("test_x[a]@grp") == "test_x[a]"
    assert ratchet.strip_group("test_x@grp") == "test_x"
    assert ratchet.strip_group("test_x") == "test_x"


def test_the_plugin_and_the_ratchet_strip_the_same_group_suffix():
    assert plugin.GROUP_SUFFIX_RE.pattern == ratchet.GROUP_SUFFIX_RE.pattern
    assert plugin.junit_node("t/test_x.py::test_y[a@1]") == "t.test_x::test_y[a@1]"


@pytest.mark.parametrize(
    "content", ["[]", '{"entries": 3}', '{"entries": [{"test": "a::b", "reason": 7}]}', "null"]
)
def test_an_allowlist_of_the_wrong_shape_is_a_problem_not_a_traceback(tmp_path, content):
    """Finding d07fb269.2: the documented `problems` path, not an AttributeError out of main."""
    path = tmp_path / "allow.json"
    path.write_text(content, encoding="utf-8")
    allowed, problems = ratchet.read_allow(path)
    assert not allowed
    assert problems


def test_a_hidden_directory_below_the_root_maps_to_its_file(tmp_path):
    """Finding ce2d2e9e.2: `tests..data.test_x` is `tests/.data/test_x.py`."""
    target = tmp_path / "tests" / ".data"
    target.mkdir(parents=True)
    (target / "test_x.py").write_text("", encoding="utf-8")
    assert (
        ratchet.nodeid_of("tests..data.test_x::test_y", tmp_path) == "tests/.data/test_x.py::test_y"
    )


def test_a_phase_entry_with_no_numbers_is_judged_on_junit_time_and_named_malformed(
    tmp_path, capsys
):
    """Finding 262b959d.2: `{}` used to read as 0 s, so a slow test could never be flagged."""
    junit = _junit(tmp_path / "j.xml", {"test_bad": 12.0})
    _phases(junit, {"test_bad": {}})
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "test_bad took 12.0 s" in out.err
    assert "malformed entry" in out.out


@pytest.mark.parametrize("entry", ["text", None, 3])
def test_a_non_object_phase_entry_is_named_malformed_not_missing(tmp_path, capsys, entry):
    """Findings 262b959d.3 and 7d7ecd77.4: the entry exists, so the note must not say it is absent."""
    junit = _junit(tmp_path / "j.xml", {"test_bad": 1.0})
    doc = {"version": 1, "tests": {"pkg.test_mod::test_bad": entry}}
    ratchet.phases_path(junit).write_text(json.dumps(doc), encoding="utf-8")
    _rc, out = _run(tmp_path, capsys, [junit], [])
    assert "malformed entry" in out.out
    assert "have no entry" not in out.out


def test_a_failed_re_time_adds_no_sample_so_the_parallel_time_stands(tmp_path, capsys):
    """Finding 7d84946c.1: a re-time that errored at 0.1 s must not become the judged time of a slow test."""
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    failed = tmp_path / "c1.xml"
    failed.write_text(
        '<?xml version="1.0"?><testsuites><testsuite name="pytest">'
        '<testcase classname="pkg.test_mod" name="test_retimed" time="0.1"><error/></testcase>'
        "</testsuite></testsuites>",
        encoding="utf-8",
    )
    rc, out = _run(tmp_path, capsys, [parallel], [], "--confirm", str(failed))
    assert rc == 1
    assert "test_retimed took 33.5 s" in out.err


def test_own_seconds_judges_cpu_when_the_entry_carries_it():
    """PLAN-ciquick-gate-contract K4: the call's CPU decides; the wall time is ignored when CPU is present."""
    entry = {
        "setup": 0.2,
        "call": 14.0,
        "teardown": 0.1,
        "shared_setup": 0.0,
        "shared_teardown": 0.0,
        "setup_cpu": 0.1,
        "call_cpu": 3.0,
        "teardown_cpu": 0.05,
        "shared_setup_cpu": 0.0,
        "shared_teardown_cpu": 0.0,
    }
    split = ratchet.own_seconds(entry)
    assert split is not None
    own, shared = split
    assert own == pytest.approx(3.15)
    assert shared == pytest.approx(0.0)


def test_own_seconds_control_without_cpu_fields_stays_on_wall_time():
    """An older phase file (no CPU fields) is judged exactly as before."""
    split = ratchet.own_seconds({"setup": 0.2, "call": 14.0, "teardown": 0.1})
    assert split is not None
    own, _ = split
    assert own == pytest.approx(14.3)


def test_a_cpu_judged_finding_prints_cpu_and_wall_and_keeps_its_key(tmp_path, capsys):
    """PLAN-ciquick-gate-contract K4b: the CPU time is judged, the wall time rides beside it, the finding key is unchanged."""
    junit = _junit(tmp_path / "j.xml", {"test_slow_cpu": 20.0})
    _phases(
        junit,
        {
            "test_slow_cpu": {
                "setup": 0.0,
                "call": 20.0,
                "teardown": 0.0,
                "setup_cpu": 0.0,
                "call_cpu": 12.0,
                "teardown_cpu": 0.0,
            }
        },
    )
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "pkg.test_mod::test_slow_cpu took 12.0 s CPU (wall 20.0 s) (> 10 s)" in out.err
    assert "::finding::pytest-slow:pkg.test_mod::test_slow_cpu" in out.err
    assert "(1 on CPU time, 0 on wall time)" in out.out


def test_a_wall_only_phase_entry_prints_wall_and_says_so(tmp_path, capsys):
    junit = _junit(tmp_path / "j.xml", {"test_slow_wall": 20.0})
    _phases(
        junit,
        {"test_slow_wall": {"setup": 0.0, "call": 14.0, "teardown": 0.0}},
    )
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "pkg.test_mod::test_slow_wall took 14.0 s wall (> 10 s)" in out.err
    assert "CPU" not in out.err
    assert "(0 on CPU time, 1 on wall time)" in out.out


def test_an_empty_string_phase_field_counts_as_zero_as_before():
    """Review 66d18ab9.1: the pre-K4 reader took `float(x or 0.0)`, so an empty-string field was 0 s; it still is, rather than turning the entry malformed."""
    split = ratchet.own_seconds({"setup": "", "call": 14.0, "teardown": "", "shared_setup": ""})
    assert split is not None
    assert split[0] == pytest.approx(14.0)


def test_a_cpu_entry_with_unusable_wall_fields_never_prints_cpu_as_wall(tmp_path, capsys):
    """Review 66d18ab9.2: the CPU figure is judged, and with no usable wall field the wall column says so instead of repeating the CPU seconds."""
    junit = _junit(tmp_path / "j.xml", {"test_slow_cpu": 20.0})
    _phases(
        junit,
        {
            "test_slow_cpu": {
                "setup": 0.0,
                "call": "n/a",
                "teardown": 0.0,
                "setup_cpu": 0.0,
                "call_cpu": 12.0,
                "teardown_cpu": 0.0,
            }
        },
    )
    rc, out = _run(tmp_path, capsys, [junit], [])
    assert rc == 1
    assert "test_slow_cpu took 12.0 s CPU (wall unknown) (> 10 s)" in out.err
    assert "wall 12.0 s" not in out.err


def _cpu_run(path: pathlib.Path, cpu: float, wall: float) -> pathlib.Path:
    junit = _junit(path, {"test_retimed": wall})
    _phases(
        junit,
        {
            "test_retimed": {
                "setup": 0.0,
                "call": wall,
                "teardown": 0.0,
                "setup_cpu": 0.0,
                "call_cpu": cpu,
                "teardown_cpu": 0.0,
            }
        },
    )
    return junit


def test_a_cpu_carrying_re_time_reports_the_fastest_samples_cpu_and_its_own_wall(tmp_path):
    """Review 66d18ab9.3: the re-time path overrides the judged time, the wall column and the basis together, all from the fastest re-time."""
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    retimes = [_cpu_run(tmp_path / "c1.xml", 12.0, 13.0), _cpu_run(tmp_path / "c2.xml", 11.0, 19.0)]
    timing = ratchet.read_timing([parallel], retimes)
    node = "pkg.test_mod::test_retimed"
    assert timing.durations[node] == pytest.approx(11.0)
    assert timing.wall[node] == pytest.approx(19.0)
    assert node in timing.cpu_judged
    assert ratchet.describe_time(node, timing) == "11.0 s CPU (wall 19.0 s)"
    # Control: a wall-only fastest re-time takes the basis back to wall even when the parallel run was CPU-judged.
    cpu_parallel = _cpu_run(tmp_path / "pc.xml", 30.0, 33.5)
    timing = ratchet.read_timing([cpu_parallel], [_phased_run(tmp_path / "w.xml", 5.4)])
    assert node not in timing.cpu_judged
    assert ratchet.describe_time(node, timing) == "5.4 s wall"


def _cpu_run_unusable_wall(path: pathlib.Path, cpu: float) -> pathlib.Path:
    junit = _junit(path, {"test_retimed": cpu})
    _phases(
        junit,
        {
            "test_retimed": {
                "setup": 0.0,
                "call": "n/a",
                "teardown": 0.0,
                "setup_cpu": 0.0,
                "call_cpu": cpu,
                "teardown_cpu": 0.0,
            }
        },
    )
    return junit


def test_a_fastest_re_time_without_a_usable_wall_drops_the_wall_column(tmp_path):
    """Review 299dd470.3: the fastest re-time decides the judged time AND the wall column, so a parallel sample's wall is not kept beside a CPU figure it did not produce."""
    node = "pkg.test_mod::test_retimed"
    parallel = _cpu_run(tmp_path / "p.xml", 30.0, 33.5)
    timing = ratchet.read_timing(
        [parallel],
        [
            _cpu_run(tmp_path / "c1.xml", 12.0, 13.0),
            _cpu_run_unusable_wall(tmp_path / "c2.xml", 11.0),
        ],
    )
    assert timing.durations[node] == pytest.approx(11.0)
    assert node not in timing.wall
    assert ratchet.describe_time(node, timing) == "11.0 s CPU (wall unknown)"


def test_the_wall_median_covers_only_the_samples_that_carry_a_wall(tmp_path):
    """Review 299dd470.3: a sample with an unusable wall is left out of the wall median instead of poisoning it."""
    node = "pkg.test_mod::test_retimed"
    timing = ratchet.read_timing(
        [_cpu_run(tmp_path / "a.xml", 12.0, 19.0), _cpu_run_unusable_wall(tmp_path / "b.xml", 12.0)]
    )
    assert timing.wall[node] == pytest.approx(19.0)


def _loaded_run(path: pathlib.Path, own: float, others: float | None) -> pathlib.Path:
    """A re-time of `own` s that ran while other processes kept `others` cores busy (None: no load recorded), the quiet limit 2.0."""
    junit = _phased_run(path, own)
    wait = quiet.Wait(
        quiet=others is not None and others <= 2.0, waited_s=0.0, busy=others, limit=2.0
    )
    quiet.write_load(junit, others, None if others is None else 2.0, wait)
    return junit


def test_a_slow_reading_from_a_quiet_re_time_is_named_confirmed(tmp_path, capsys):
    """#c48ffcf5: a test over the threshold in a re-time taken on a quiet machine is its own cost, and the finding says so."""
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    retimes = [
        _loaded_run(tmp_path / "c1.xml", 12.0, 9.0),
        _loaded_run(tmp_path / "c2.xml", 11.0, 0.5),
    ]
    rc, out = _run(
        tmp_path, capsys, [parallel], [], *[a for j in retimes for a in ("--confirm", str(j))]
    )
    assert rc == 1
    assert (
        "test_retimed took 11.0 s wall (> 10 s); confirmed by a re-time on a quiet machine (others busy 0.5 core(s))"
        in out.err
    )
    assert "2 re-time(s), 1 on a quiet machine; 1 test(s) re-timed" in out.out


def test_control_a_slow_reading_from_busy_re_times_still_fails_and_names_the_load(tmp_path, capsys):
    """Unchecked is not a pass: every re-time ran with 9 and 7 cores busy elsewhere, so the reading may be contention, and the test still fails with the load named."""
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    retimes = [
        _loaded_run(tmp_path / "c1.xml", 16.0, 9.0),
        _loaded_run(tmp_path / "c2.xml", 15.0, 7.0),
    ]
    rc, out = _run(
        tmp_path, capsys, [parallel], [], *[a for j in retimes for a in ("--confirm", str(j))]
    )
    assert rc == 1
    assert (
        "every re-time ran on a busy machine (others busy at least 7.0 core(s), quiet is <= 2.0)"
        in out.err
    )
    assert "::finding::pytest-slow:pkg.test_mod::test_retimed" in out.err
    assert "2 re-time(s), 0 on a quiet machine" in out.out


@pytest.mark.parametrize(
    ("seconds", "loads", "rc"),
    [
        (10.1, [9.0, 7.0], 0),
        (13.4, [9.0, 7.0], 0),
        (13.6, [9.0, 7.0], 1),
        (10.1, [9.0, 0.5], 1),
        (13.0, [9.0, 0.5], 1),
        (10.1, [9.0, None], 1),
    ],
)
def test_a_reading_barely_over_needs_one_quiet_re_time_to_be_a_finding(
    tmp_path, capsys, seconds, loads, rc
):
    """2026-12-25: one test at 10.1 s beside another job cost a full run of 45 minutes, and on 2026-12-28 ten at up to 13.0 s did. Further over, one quiet re-time or an unknown load keep the finding."""
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    retimes = [
        _loaded_run(tmp_path / ("c%d.xml" % i), seconds, load) for i, load in enumerate(loads)
    ]
    got, out = _run(
        tmp_path, capsys, [parallel], [], *[a for j in retimes for a in ("--confirm", str(j))]
    )
    assert got == rc
    assert ("barely over 10 s" in out.out) == (rc == 0)
    assert ("::finding::pytest-slow:" in out.err) == (rc == 1)


def test_control_a_re_time_without_a_load_record_is_named_unrecorded(tmp_path, capsys):
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    retime = _loaded_run(tmp_path / "c1.xml", 12.0, None)
    rc, out = _run(tmp_path, capsys, [parallel], [], "--confirm", str(retime))
    assert rc == 1
    assert "no re-time recorded the machine's load" in out.err


def test_control_a_fast_busy_re_time_passes_since_contention_only_adds_time(tmp_path, capsys):
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    retime = _loaded_run(tmp_path / "c1.xml", 6.0, 9.0)
    rc, out = _run(tmp_path, capsys, [parallel], [], "--confirm", str(retime))
    assert rc == 0, out.err


# `pytest_slow_quiet` (#c48ffcf5): the re-times wait for a quiet machine and record the load they ran under. The machine is a fake `/proc/stat` (a sequence of samples) and the clock a counter, so no test waits on the real machine; one test reads the real `/proc/stat` once, as the control that the parser fits the kernel's format.

REAL_SHAPE = (
    "cpu  278992835 8880823 58983855 552594595 2524795 0 452008 0 18611131 0\n"
    "cpu0 10236655 332440 2614396 23500103 115275 0 37446 0 758731 0\n"
    "cpu1 10321973 366771 2105556 24666742 80202 0 43994 0 402917 0\n"
    "intr 1 2 3\n"
)


def test_parse_stat_reads_busy_total_and_the_cpu_count():
    sample = quiet.parse_stat(REAL_SHAPE)
    assert sample is not None
    busy = 278992835 + 8880823 + 58983855 + 0 + 452008 + 0
    assert sample.busy == busy
    assert sample.total == busy + 552594595 + 2524795
    assert sample.cpus == 2


@pytest.mark.parametrize(
    "text", ["", "intr 1 2\n", "cpu  1 2 x 4 5\ncpu0 1 2 3 4 5\n", "cpu  1 2 3 4 5\n"]
)
def test_control_a_stat_without_an_aggregate_line_or_a_cpu_line_is_unreadable(text):
    assert quiet.parse_stat(text) is None


@pytest.mark.skipif(sys.platform != "linux", reason="/proc/stat is Linux-only")
def test_control_the_real_proc_stat_parses_when_present():
    sample = quiet.read_sample()
    assert sample is not None
    assert sample.cpus >= 1
    assert sample.total >= sample.busy > 0


def test_busy_cores_is_the_busy_share_of_every_cpu():
    a = quiet.Sample(busy=100, total=1000, cpus=8)
    b = quiet.Sample(busy=500, total=2000, cpus=8)
    assert quiet.busy_cores(a, b) == pytest.approx(3.2)
    assert quiet.busy_cores(a, a) is None, "no time passed is no reading"
    assert quiet.busy_cores(None, b) is None
    assert quiet.busy_cores(a, quiet.Sample(busy=500, total=2000, cpus=4)) is None


def test_the_quiet_limit_is_a_quarter_of_the_cpus_and_at_least_one():
    assert quiet.quiet_limit(24) == 6.0
    assert quiet.quiet_limit(2) == 1.0


def _machine(busy_per_window: list[float], cpus: int = 8):
    """A reader whose consecutive windows (two reads each) show `busy_per_window[i]` busy cores, the last value repeating."""
    busy = 0.0
    total = 0
    reads = 0

    def read() -> quiet.Sample:
        nonlocal busy, total, reads
        reads += 1
        if reads % 2 == 0:
            window = min(reads // 2 - 1, len(busy_per_window) - 1)
            busy += busy_per_window[window] * 100
            total += cpus * 100
        return quiet.Sample(busy=int(busy), total=total, cpus=cpus)

    return read


class _Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.now += seconds


def test_wait_for_quiet_waits_out_a_busy_spell_and_reports_how_long():
    clock = _Clock()
    wait = quiet.wait_for_quiet(
        60, read=_machine([7.0, 7.0, 7.0, 1.0]), sleep=clock.sleep, clock=clock, poll_s=1.0
    )
    assert wait.quiet is True
    assert wait.waited_s == pytest.approx(4.0)
    assert wait.busy == pytest.approx(1.0)
    assert "quiet after 4 s" in wait.describe()


def test_control_wait_for_quiet_gives_up_at_its_budget_and_says_it_is_busy():
    clock = _Clock()
    wait = quiet.wait_for_quiet(5, read=_machine([7.0]), sleep=clock.sleep, clock=clock, poll_s=1.0)
    assert wait.quiet is False
    assert wait.waited_s == pytest.approx(5.0)
    assert "did not go quiet within 5 s" in wait.describe()


def test_control_a_quiet_machine_is_not_waited_on_past_one_window():
    clock = _Clock()
    wait = quiet.wait_for_quiet(
        60, read=_machine([0.5]), sleep=clock.sleep, clock=clock, poll_s=1.0
    )
    assert (wait.quiet, wait.waited_s) == (True, pytest.approx(1.0))


def test_an_unreadable_load_is_unknown_never_quiet():
    clock = _Clock()
    wait = quiet.wait_for_quiet(60, read=lambda: None, sleep=clock.sleep, clock=clock)
    assert wait.quiet is None
    assert "cannot be read" in wait.describe()


def test_the_meter_takes_the_re_times_own_cpu_out_of_the_machines_load():
    """The re-time's own tree used 2 cores for the 10 s window, the machine 5: the others kept 3 busy. Without the subtraction a heavy test would read its own children as the machine's load."""
    reads = iter(
        [quiet.Sample(busy=0, total=0, cpus=8), quiet.Sample(busy=5000, total=8000, cpus=8)]
    )
    own = iter([100.0, 120.0])
    clock = iter([0.0, 10.0])
    meter = quiet.Meter(
        read=lambda: next(reads), own_cpu=lambda: next(own), clock=lambda: next(clock)
    )
    meter.start()
    others, limit = meter.stop()
    assert others == pytest.approx(3.0)
    assert limit == 2.0


def test_the_load_record_round_trips_beside_its_junit(tmp_path):
    junit = tmp_path / "slow-confirm-1.xml"
    wait = quiet.Wait(quiet=True, waited_s=3.0, busy=0.5, limit=2.0)
    quiet.write_load(junit, 1.5, 2.0, wait)
    assert quiet.load_path(junit).name == "slow-confirm-1.load.json"
    assert quiet.read_load(junit) == (1.5, 2.0)
    assert quiet.is_quiet(*quiet.read_load(junit))
    quiet.write_load(junit, None, None, wait)
    assert quiet.read_load(junit) == (None, None)
    assert not quiet.is_quiet(None, None), "an unknown load is not a quiet one"
    assert quiet.read_load(tmp_path / "absent.xml") == (None, None)
    assert not quiet.is_quiet(2.5, 2.0)


def test_a_slow_test_with_no_re_time_sample_still_names_its_load_basis(tmp_path, capsys):
    """Review e78cba49.3: a test over the threshold that no re-time wrote a sample for keeps the parallel reading, and the finding says no load was recorded."""
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    rc, out = _run(tmp_path, capsys, [parallel], [])
    assert rc == 1
    assert "no re-time recorded its load" in out.err


# THE CLOCK (2026-12-23): ci:quick read 15 untouched tests over the limit while the board's 65 W held the performance cores at 3.0 of 5.0 GHz.


def _clocked_run(
    path: pathlib.Path, cpu: float, share: float | None, wall: float = 30.0
) -> pathlib.Path:
    junit = _cpu_run(path, cpu, wall)
    # A quiet machine, so that the clock alone decides.
    wait = quiet.Wait(quiet=True, waited_s=0.0, busy=0.5, limit=2.0)
    quiet.write_load(junit, 0.5, 2.0, wait, share)
    return junit


@pytest.mark.parametrize(
    ("cpu", "share", "rc"),
    [
        (12.9, 0.62, 0),  # 8.0 s of work at the full clock
        (12.9, 1.0, 1),
        (12.9, None, 1),  # an unread clock excuses nothing
        (12.9, "0.1", 1),
        (12.9, True, 1),
        (12.9, -0.5, 1),
        (25.9, 0.62, 1),  # a really slow test stays red
        (25.9, 0.05, 1),  # no share takes off more than half
        (9.0, 7.0, 0),  # and none adds anything
    ],
)
def test_a_re_times_cpu_seconds_count_at_the_full_clock(tmp_path, capsys, cpu, share, rc):
    parallel = _cpu_run(tmp_path / "p.xml", 33.5, 40.0)
    retime = _clocked_run(tmp_path / "c1.xml", cpu, share)
    got, out = _run(tmp_path, capsys, [parallel], [], "--confirm", str(retime))
    assert got == rc, out.err


def test_control_wall_seconds_are_never_corrected_by_the_clock(tmp_path, capsys):
    retime = _phased_run(tmp_path / "c1.xml", 12.9)
    wait = quiet.Wait(quiet=True, waited_s=0.0, busy=0.5, limit=2.0)
    quiet.write_load(retime, 0.5, 2.0, wait, 0.62)
    parallel = _phased_run(tmp_path / "p.xml", 33.5)
    rc, _out = _run(tmp_path, capsys, [parallel], [], "--confirm", str(retime))
    assert rc == 1


def _cpufreq(base: pathlib.Path, clocks: dict[int, tuple[object, object]]) -> pathlib.Path:
    for cpu, (now, top) in clocks.items():
        freq = base / ("cpu%d" % cpu) / "cpufreq"
        freq.mkdir(parents=True)
        (freq / "scaling_cur_freq").write_text("%s\n" % now)
        (freq / "cpuinfo_max_freq").write_text("%s\n" % top)
    return base


def test_the_clock_share_is_the_fastest_cpus_since_an_idle_one_reads_low(tmp_path):
    base = _cpufreq(
        tmp_path,
        {0: (800000, 5000000), 1: (3000000, 5000000), 2: (4900000, 5000000), 3: ("x", 5000000)},
    )
    assert quiet.clock_share(base, [0, 1]) == pytest.approx(0.6)
    # CPU 2 is fast, but the run may not use it.
    assert quiet.clock_share(base, [0, 1, 2]) == pytest.approx(0.98)
    assert quiet.clock_share(base, [3, 9]) is None


def test_the_meter_averages_the_clock_over_the_re_time_and_an_unreadable_one_is_none():
    shares = iter([0.5, None, 0.7])
    seen = threading.Event()

    def share():
        got = next(shares, "end")
        if got == "end":
            seen.set()
            return None
        return got

    meter = quiet.Meter(read=lambda: None, share=share, share_poll_s=0.001)
    meter.start()
    assert seen.wait(10)
    assert meter.clock_share() == pytest.approx(0.6)
    blind = quiet.Meter(read=lambda: None, share=lambda: None, share_poll_s=0.001)
    blind.start()
    assert blind.clock_share() is None


def test_a_hosted_runner_has_its_spread_and_nothing_else_has() -> None:
    """2026-12-30: unchanged tests read 10.1 to 11.7 s on the hosted runners, other ones in each run."""
    slow = [("a::over", 15.5), ("a::spread", 11.7), ("a::edge", 12.5)]
    assert ratchet.split_hosted(slow, 10.0, hosted=True) == (
        [("a::over", 15.5)],
        [("a::spread", 11.7), ("a::edge", 12.5)],
    )
    # CONTROL: the workstation judges by the plain threshold.
    assert ratchet.split_hosted(slow, 10.0, hosted=False) == (slow, [])
