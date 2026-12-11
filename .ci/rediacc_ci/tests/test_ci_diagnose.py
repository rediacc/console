"""`rediacc_ci.ci.ci_diagnose`, driven against the REAL run that motivated it.

Console CI run 36953549081 (PR #591, head a7f30558, attempt 1) was cancelled with nothing failed. The fixtures under `fixtures/ci_diagnose/` are that run's own API answers, trimmed to the fields read and passed through `sanitize()`: the run, its 166 jobs, the head's run list, Watchdog Monitor run 36956399799's job and annotations, and the budget-violating job's log (every line of the failing step, and one line per
30 s outside it, so no silence is manufactured). The four `synthetic_*.log` files are hand-written shapes for the signatures that run does not carry.

HERMETIC. A dict-backed fetcher serves the fixtures and records every path asked for; nothing here reaches GitHub, and a path with no fixture answers an error rather than an empty success, so a read the code did not mean to make fails loudly.
"""

from __future__ import annotations

import importlib.util
import json
import pathlib
import re
from typing import Any

import pytest

from rediacc_ci import paths, workflows
from rediacc_ci.ci import ci_diagnose as D
from rediacc_ci.core import ghx

FIX = pathlib.Path(__file__).resolve().parent / "fixtures" / "ci_diagnose"
RUN = 36953549081
JOB = 110673642600
HEAD = "a7f305585530b61da88faf297b9d5805e5eb2b98"
BUDGET_JOB = "Tests + Infra / E2E Workers (fedora-43, 1/8)"


def _load(name):
    return json.loads((FIX / name).read_text(encoding="utf-8"))


class FakeFetch:
    """Answers from a {path-prefix: payload} table and records every call."""

    def __init__(self, routes, texts=None):
        self.routes = routes
        self.texts = texts or {}
        self.calls = []

    def json(self, path):
        self.calls.append(path)
        for prefix, payload in self.routes.items():
            if path == prefix or path.startswith(prefix + "?"):
                return payload, ""
        return None, "no fixture for %s" % path

    def text(self, path):
        self.calls.append(path)
        if path in self.texts:
            return self.texts[path], ""
        return None, "no fixture for %s" % path


def real_routes(**over):
    jobs = _load("jobs_36953549081_attempt1.json")
    routes = {
        "actions/runs/%s/attempts/1" % RUN: _load("run_36953549081_attempt1.json"),
        "actions/runs/%s/attempts/1/jobs" % RUN: jobs,
        "actions/runs": _load("runs_head_a7f30558.json"),
        "actions/runs/36956399799/jobs": _load("watchdog_jobs_36956399799.json"),
        "check-runs/110680194371/annotations": _load("annotations_110680194371.json"),
        "check-runs/%s/annotations" % JOB: _load("annotations_110673642600.json"),
    }
    routes.update(over)
    return routes


def real_texts():
    return {
        "actions/jobs/%s/logs" % JOB: (FIX / "job_110673642600.log").read_text(encoding="utf-8")
    }


def the_job():
    return next(j for j in _load("jobs_36953549081_attempt1.json")["jobs"] if j["id"] == JOB)


# ---- the real run ---------------------------------------------------------------


def test_the_real_run_reads_cancelled_by_the_watchdog_budget(tmp_path, monkeypatch):
    # The recorded run's job name carries its leg count ("1/8"), and check:ci-budget-freshness prunes names the shard manifests no longer ship, so a leg-count change removes that row from the committed lane-durations.json. The table is injected here; test_p90_table_reads_the_committed_lane_durations covers the committed read.
    monkeypatch.setattr(D, "_p90_table", lambda: {the_job()["name"]: 8.6})
    fetch = FakeFetch(real_routes(), real_texts())
    d = D.diagnose(fetch, RUN, attempt=1, cache_dir=tmp_path)
    assert d["schema"] == "ci-verdict/v1"
    assert d["verdict"] == "cancelled"
    assert d["head_sha"] == HEAD
    cause = d["cause"]
    assert cause["kind"] == "watchdog-budget", cause
    assert cause["job"] == BUDGET_JOB
    assert cause["minutes"] == 20.1
    assert cause["budget_min"] == 20
    assert cause["watchdog_run"] == 36956399799
    ff = d["first_failure"]
    assert ff["job_id"] == JOB
    assert ff["step"] == "Run E2E Tests (Workers)"
    assert ff["category"] == "infra-likely"
    assert ff["signature"] == "slow-setup"
    assert ff["p90_s"] == 516, (
        "the job's recorded p90 (8.6 min) must be quoted beside its 1069 s step"
    )
    assert any("(916s)" in ln for ln in ff["excerpt"]), ff["excerpt"]
    assert d["next"] == ".ci/scripts/ci/ci-trace.py --job %s --errors" % JOB


def test_p90_table_reads_the_committed_lane_durations():
    table = D._p90_table()
    assert table, "lane-durations.json must carry a non-empty job_p90_minutes table"
    assert all(isinstance(v, (int, float)) for v in table.values()), table


def test_the_real_run_names_the_900_second_silence(tmp_path):
    """The whole log never went quiet for more than ~500 s; rediacc11's own stream did, for ~950 s."""
    d = D.diagnose(FakeFetch(real_routes(), real_texts()), RUN, attempt=1, cache_dir=tmp_path)
    top = d["gaps"][0]
    assert top["stream"] == "rediacc11", d["gaps"]
    assert 900 <= top["s"] <= 1000, d["gaps"]
    assert all(g["s"] < 600 for g in d["gaps"] if g["stream"] == ""), d["gaps"]


def test_render_is_bounded_and_names_cause_gap_and_next(tmp_path):
    d = D.diagnose(FakeFetch(real_routes(), real_texts()), RUN, attempt=1, cache_dir=tmp_path)
    text = D.render(d)
    lines = text.splitlines()
    assert len(lines) <= 12, text
    assert len(text) <= 1500, text
    assert lines[0].startswith("CANCELLED  Console CI run %s attempt 1 @ a7f30558" % RUN)
    assert "watchdog-budget" in text
    assert "ran 20.1m (budget 20m)" in text
    assert "947s silent on vm=rediacc11" in text
    assert "newer push" not in text
    assert lines[-1] == "  next: .ci/scripts/ci/ci-trace.py --job %s --errors" % JOB


def test_render_budget_holds_on_a_huge_excerpt():
    d = {
        "verdict": "red",
        "run_id": 1,
        "first_failure": {"name": "x" * 400, "excerpt": ["y" * 400] * 50, "job_id": 2},
        "gaps": [{"s": 999, "stream": "", "at": "00:00:00", "before": "z" * 400}] * 3,
        "next": "n" * 400,
        "cause": {"kind": "unknown", "detail": "d" * 400},
    }
    text = D.render(d)
    assert len(text.splitlines()) <= 12
    assert len(text) <= 1500


def test_the_watchdog_read_is_bounded():
    fetch = FakeFetch(real_routes(), real_texts())
    D.cancel_cause(
        fetch,
        _load("run_36953549081_attempt1.json"),
        jobs=_load("jobs_36953549081_attempt1.json")["jobs"],
    )
    assert len(fetch.calls) <= 4, fetch.calls


# ---- cancel attribution: controls ----------------------------------------------


def test_superseded_when_the_pr_head_moved():
    routes = real_routes(**{"actions/runs/36956399799/jobs": {"jobs": []}})
    run = _load("run_36953549081_attempt1.json")
    cause = D.cancel_cause(FakeFetch(routes), run, pr_head="b" * 40, jobs=[])
    assert cause["kind"] == "superseded"
    assert "bbbbbbbb" in cause["detail"]


def test_unknown_when_nothing_proves_a_cause():
    routes = real_routes(**{"actions/runs": {"workflow_runs": []}})
    cause = D.cancel_cause(
        FakeFetch(routes), _load("run_36953549081_attempt1.json"), pr_head=HEAD, jobs=[]
    )
    assert cause["kind"] == "unknown"
    assert "not proven superseded" in cause["detail"]


def test_timeout_kill_without_watchdog_evidence():
    routes = real_routes(**{"actions/runs": {"workflow_runs": []}})
    cause = D.cancel_cause(
        FakeFetch(routes), _load("run_36953549081_attempt1.json"), jobs=[the_job()]
    )
    assert cause["kind"] == "timeout-kill", cause
    assert cause["job"] == BUDGET_JOB, cause


def test_manual_cancel_by_a_person_and_not_by_a_bot():
    run = _load("run_36953549081_attempt1.json")
    job = dict(the_job(), id=7)
    base: dict[str, object] = {"actions/runs": {"workflow_runs": []}}
    person = [{"title": "", "message": "The run was canceled forcefully by @someone."}]
    bot = [{"title": "", "message": "The run was canceled forcefully by @github-actions[bot]."}]
    got = D.cancel_cause(
        FakeFetch(dict(base, **{"check-runs/7/annotations": person})), run, jobs=[job]
    )
    assert got["kind"] == "manual"
    assert "@someone" in got["detail"]
    got = D.cancel_cause(
        FakeFetch(dict(base, **{"check-runs/7/annotations": bot})), run, jobs=[job]
    )
    assert got["kind"] == "unknown"


def test_watchdog_failure_cancel_without_a_budget_line():
    ann = [
        {
            "title": "Watchdog: pipeline-cancelled",
            "message": "Pipeline cancelled by the watchdog: Quality / Static failed",
        }
    ]
    routes = real_routes(**{"check-runs/110680194371/annotations": ann})
    cause = D.cancel_cause(FakeFetch(routes), _load("run_36953549081_attempt1.json"), jobs=[])
    assert cause["kind"] == "watchdog-failure"
    assert "Quality / Static" in cause["detail"]


def test_report_only_budget_line_is_not_a_cause():
    ann = [
        {
            "title": "",
            "message": "CI BUDGET VIOLATION (report-only): 'whole pipeline' at 37.8m, budget 35m",
        }
    ]
    routes = real_routes(
        **{
            "check-runs/110680194371/annotations": ann,
            "actions/runs/36956399799/jobs": _load("watchdog_jobs_36956399799.json"),
        }
    )
    cause = D.cancel_cause(
        FakeFetch(routes), _load("run_36953549081_attempt1.json"), pr_head=HEAD, jobs=[]
    )
    assert cause["kind"] != "watchdog-budget"


def test_a_watchdog_run_from_a_later_attempt_is_not_this_attempts_evidence():
    run = dict(
        _load("run_36953549081_attempt1.json"),
        run_started_at="2026-10-02T05:54:59Z",
        updated_at="2026-10-02T06:30:00Z",
    )
    cause = D.cancel_cause(FakeFetch(real_routes()), run, pr_head=HEAD, jobs=[])
    assert cause["kind"] != "watchdog-budget", cause


# ---- the rest of the verdict -----------------------------------------------------


def test_a_failed_job_is_red_and_never_a_nonblocking_one():
    jobs = [
        {
            "id": 1,
            "name": "Publish CI Verdict",
            "conclusion": "failure",
            "completed_at": "2026-01-01T00:00:00Z",
        },
        {
            "id": 2,
            "name": "CI Verdict",
            "conclusion": "failure",
            "completed_at": "2026-01-01T00:00:01Z",
        },
        {
            "id": 3,
            "name": "Quality / Static",
            "conclusion": "failure",
            "completed_at": "2026-01-01T00:05:00Z",
        },
        {
            "id": 4,
            "name": "Quality / Code",
            "conclusion": "timed_out",
            "completed_at": "2026-01-01T00:03:00Z",
        },
    ]
    assert D.first_failure(jobs)["id"] == 4
    assert D.first_failure(jobs[:2]) is None


def test_the_pr_review_is_never_the_first_failure_of_a_console_ci_run():
    # Operator ruling 2026-10-03: Review Complete is a required check again, so it counts toward the verdict, while Review Status and Claude Review report through it. All three run in their own workflows, so none is the root cause of a Console CI run, while Review Gate (a Console CI job) still is.
    jobs = [
        {
            "id": 1,
            "name": "Review Complete",
            "conclusion": "failure",
            "completed_at": "2026-01-01T00:00:00Z",
        },
        {
            "id": 2,
            "name": "Review Status",
            "conclusion": "failure",
            "completed_at": "2026-01-01T00:00:01Z",
        },
        {
            "id": 3,
            "name": "Claude Review",
            "conclusion": "timed_out",
            "completed_at": "2026-01-01T00:00:02Z",
        },
    ]
    assert D.first_failure(jobs) is None
    gate = {
        "id": 4,
        "name": "Review Gate",
        "conclusion": "failure",
        "completed_at": "2026-01-01T00:00:03Z",
    }
    assert D.first_failure([*jobs, gate])["id"] == 4
    assert D._blocking("Review Complete")
    for name in ("Review Status", "Claude Review"):
        assert not D._blocking(name), name
    for name in ("Review Complete", "Review Status", "Claude Review"):
        assert D._aggregator(name), name
    # The aggregator match is a substring match, so none of the three may hide inside Review Gate.
    assert not D._aggregator("Review Gate")
    assert D._blocking("Review Gate")


def test_green_run_has_no_next_and_unreadable_run_says_why():
    run = {
        "id": 5,
        "name": "Console CI",
        "status": "completed",
        "conclusion": "success",
        "head_sha": HEAD,
        "run_attempt": 1,
    }
    jobs = {"total_count": 1, "jobs": [{"id": 9, "name": "Build", "conclusion": "success"}]}
    d = D.diagnose(FakeFetch({"actions/runs/5": run, "actions/runs/5/attempts/1/jobs": jobs}), 5)
    assert d["verdict"] == "green"
    assert d["next"] == ""
    assert d["cause"] is None
    d = D.diagnose(FakeFetch({}), 6)
    assert d["verdict"] == "unknown"
    assert "could not read run 6" in d["next"]


def test_failing_step_slice_picks_the_cancelled_step():
    log = (FIX / "job_110673642600.log").read_text(encoding="utf-8")
    step, lines = D.failing_step_slice(log, the_job())
    assert step == "Run E2E Tests (Workers)"
    assert lines
    assert all(ln >= "2026-10-02T02:22:5" for ln in lines), lines[:2]
    # The Bitwarden 503 at 02:20:44 was retried and passed; it sits OUTSIDE the slice and must not classify the job.
    assert not any("bws-secrets" in ln for ln in lines)
    assert D.classify(log.splitlines())[1] == "bitwarden-5xx"
    assert D.classify(lines) == ("infra-likely", "slow-setup")


def test_job_log_is_cached_once_complete(tmp_path):
    fetch = FakeFetch({}, {"actions/jobs/1/logs": "\x1b[36mhello\x1b[0m\n"})
    assert D.job_log(fetch, 1, cache_dir=tmp_path) == ("hello\n", "")
    assert D.job_log(fetch, 1, cache_dir=tmp_path) == ("hello\n", "")
    assert fetch.calls == ["actions/jobs/1/logs"]
    live = FakeFetch({}, {"actions/jobs/2/logs": "x\n"})
    D.job_log(live, 2, completed=False, cache_dir=tmp_path)
    D.job_log(live, 2, completed=False, cache_dir=tmp_path)
    assert len(live.calls) == 2
    assert not (tmp_path / "2.log").exists()


# ---- gaps: anti-vacuity ------------------------------------------------------------


def test_log_gaps_min_s_is_load_bearing():
    log = (FIX / "job_110673642600.log").read_text(encoding="utf-8")
    assert D.log_gaps(log, min_s=120)
    assert D.log_gaps(log, min_s=2000) == []
    tiny = "2026-01-01T00:00:00.0Z a\n2026-01-01T00:01:59.0Z b\n2026-01-01T00:04:00.0Z c\n"
    assert [g["s"] for g in D.log_gaps(tiny, min_s=120)] == [121]


# ---- signatures: a hit and a near miss for every row ------------------------------

SIG_CASES = {
    "bitwarden-5xx": (
        "bws-secrets: attempt 4 of 4 failed (Received error message from server: [502 Bad Gateway])",
        "bws-secrets: fetch succeeded on attempt 2 of 4",
    ),
    "registry-refused": (
        "Error response from daemon: unexpected status code 403 Forbidden for https://x",
        "served 403 requests from the Forbidden City cache",
    ),
    "runner-lost": (
        "The runner has received a shutdown signal. This can happen when ...",
        "Runner shutdown hooks registered",
    ),
    "github-api-5xx": (
        "budget_report: gh api repos/o/r/actions/runs/1/jobs exited 1 [failed]: gh: Server Error (HTTP 502)",
        "gh: Not Found (HTTP 404)",
    ),
    "pkg-mirror": (
        "Curl error (28): Timeout was reached for https://mirror/repodata/repomd.xml",
        "Metadata cache created.",
    ),
    "pkg-install-stall": (
        "apt install of btrfs-progs failed or stalled past 30s in all 3 attempts",
        "apt install of btrfs-progs attempt 1/3 failed or stalled past 30s; retrying in 10s",
    ),
    "network": (
        "read tcp 10.0.0.1:443: read: ECONNRESET",
        "ECONNRESETS_TOTAL=0 counter exported",
    ),
    "slow-setup": (
        'level=info msg="[setup] essentials end 1790908732 (916s)" vm=rediacc11',
        'level=info msg="[setup] essentials end 1790907838 (23s)" vm=rediacc1',
    ),
    "go-fail": ("--- FAIL: TestPkgInstallRetry (0.50s)", "--- PASS: TestPkgInstallRetry (0.50s)"),
    "go-pkg-fail": (
        "FAIL\texample.com/mod/cmd/tool\t75.457s",
        "FAIL",
    ),
    "gate-finding": (
        "::finding::P-A1:b7ac548bf529",
        "findings: 0 (::finding:: lines would appear here)",
    ),
    "pytest-failed": (
        "FAILED tests/test_x.py::test_y - AssertionError",
        "collected 3 items; 0 FAILED",
    ),
    "assertion": ("AssertionError: expected 2, got 3", "assertions: 12 passed"),
    "playwright-fail": (
        "  ✘  1 [chromium] login.spec.ts:3:1 logs in (5.2s)",
        "  ✓  1 [chromium] login.spec.ts",
    ),
    "panic": ("panic: runtime error: index out of range", "panicked=false; no panics recorded"),
    "error": ("Error: Cannot find module 'x'", "##[error]Process completed with exit code 1."),
    "step-error": (
        "##[error]Production vulnerabilities: 1 critical, 0 high, 4 total",
        "##[error]The operation was canceled.",
    ),
    "check-failed": (
        "Dependency check FAILED: 2 must upgrade, 0 major(s) awaiting a decision",
        "0 FAILED, 12 passed",
    ),
    "upstream-unreachable": (
        "  Bitwarden CLI (pinned 2026.9.0): GET api.github.com/repos/bitwarden/clients/releases -> HTTP 503, after 3 attempt(s)",
        "? Bitwarden CLI: attempt 1 of 3 failed (HTTP 503), asking again in 2 s",
    ),
    "audit-finding": (
        "\u2717 Stale allowlist entry: 1244012 does not appear in audit-report.json",
        "\u2713 No production vulnerabilities",
    ),
    "pin-stale": (
        "\u2717 1 devcontainer pin(s) are behind upstream:",
        "\u2713 Every devcontainer pin is current or deferred (5 of 5 compared with upstream, 0 held).",
    ),
    "auth-401": (
        "gh: Bad credentials (HTTP 401)",
        "retrying after 4013 ms",
    ),
    "secret-expired": (
        "Error: the BWS access token has expired",
        "token expiry is 2027-01-01, 41 days left",
    ),
    "billing-refused": (
        "The job was not started because recent account payments have failed or your spending limit needs to be increased.",
        "billing report written to billing.json",
    ),
}


def test_every_signature_has_a_case():
    assert {row[0] for row in D.SIGNATURES} == set(SIG_CASES)


@pytest.mark.parametrize("sid", sorted(SIG_CASES))
def test_signature_hit_and_near_miss(sid):
    hit, miss = SIG_CASES[sid]
    got = D._sig_hit("2026-01-01T00:00:00.0000000Z " + hit)
    assert got is not None, sid
    assert got[0] == sid, (sid, got)
    near = D._sig_hit("2026-01-01T00:00:00.0000000Z " + miss)
    assert near is None or near[0] != sid, (sid, near)


def test_apt_mirror_stall_is_infra_not_the_generic_error():
    """E2E Workers run 37660537647, job 112927927330: renet's rclone install stalled on an apt mirror, and the only other signature was the `Error:` wrapper line."""
    lines = (FIX / "job_112927927330_apt_stall_tail.log").read_text(encoding="utf-8").splitlines()
    assert D.classify(lines) == ("infra-likely", "pkg-install-stall")


def test_the_same_error_wrapper_without_a_stall_stays_code():
    """Control: the wrapper line and the per-attempt retry lines alone (a retry that may have succeeded) are no infra verdict."""
    lines = [
        "2026-10-07T18:22:20.0000000Z [renet:err] Error: failed to install btrfs-progs on worker: ssh command failed: exit status 1",
        "2026-10-07T18:22:20.0000000Z apt install of btrfs-progs attempt 1/3 failed or stalled past 30s; retrying in 10s",
    ]
    assert D.classify(lines) == ("code-likely", "error")


def test_a_go_test_failure_outranks_a_stall_in_the_same_log():
    """A test runner's own failure line wins over an infra row: a rerun would not fix a failed test."""
    lines = [
        "2026-10-07T18:20:00.0000000Z --- FAIL: TestX (0.1s)",
        "2026-10-07T18:22:20.0000000Z apt install of btrfs-progs failed or stalled past 30s in all 3 attempts",
    ]
    assert D.classify(lines) == ("code-likely", "go-fail")


GO_FAIL_EXCERPT = "job_133045740418_go_test_fail_excerpt.log"


def _go_fail_lines():
    return (FIX / GO_FAIL_EXCERPT).read_text(encoding="utf-8").splitlines()


def test_a_go_job_with_passing_stall_simulations_reads_the_test_failure():
    """Quality / Go job 133045740418 (run 43789577407): passing tests logged simulated apt stalls, `--- FAIL: TestRunRepositoryLicenseStatusJSON` was the failure."""
    lines = _go_fail_lines()
    assert D.classify(lines) == ("code-likely", "go-fail")
    quoted = "\n".join(D.excerpt(lines))
    assert "TestRunRepositoryLicenseStatusJSON" in quoted
    assert "stalled past" not in quoted


def test_the_package_fail_line_alone_is_a_test_failure():
    lines = ["2026-11-16T02:13:22.2243890Z FAIL\texample.com/mod/cmd/tool\t75.457s"]
    assert D.classify(lines) == ("code-likely", "go-pkg-fail")


def test_a_stall_inside_a_test_log_line_is_no_infra_verdict_when_the_log_has_a_verdict():
    """Control: the `_test.go:<n>:` lines of a log that also holds a PASS verdict: the simulated stall is not read."""
    lines = [ln for ln in _go_fail_lines() if "_test.go:" in ln]
    lines.append("2026-11-16T02:13:22.3000000Z --- PASS: TestOther (0.00s)")
    assert any("stalled past" in ln for ln in lines)
    assert D.classify(lines) == ("unknown", "")


def test_a_cut_off_log_with_a_stall_in_a_test_log_line_stays_infra():
    """A run cut off by the runner has no FAIL/ok/PASS line; a stall printed through `t.Fatalf` is the real failure."""
    lines = [ln for ln in _go_fail_lines() if "_test.go:" in ln]
    assert any("stalled past" in ln for ln in lines)
    assert D.classify(lines) == ("infra-likely", "pkg-install-stall")


STALL_TEST_LINE = "2026-11-16T02:13:20.0000000Z     x_test.go:12: apt install of jq failed or stalled past 30s in all 3 attempts"


def test_a_gate_fail_line_is_no_test_verdict():
    """A non-Go gate line `FAIL: check:foo` plus a cut-off stall in a test log line still reads infra."""
    lines = ["2026-11-16T02:13:19.0000000Z FAIL: check:foo", STALL_TEST_LINE]
    assert not D._has_test_verdict(lines)
    assert D.classify(lines) == ("infra-likely", "pkg-install-stall")


def test_real_runner_verdict_shapes_switch_the_infra_skip_off():
    """Control: a package `FAIL<TAB>pkg`, an `ok  <TAB>pkg`, a bare PASS and a pytest case line are verdicts."""
    shapes = [
        "FAIL\texample.com/mod/a\t0.1s",
        "ok  \texample.com/mod/a\t0.1s",
        "PASS",
        "FAILED tests/test_x.py::test_y - assert 0",
        "tests/test_x.py::test_y PASSED                                      [ 50%]",
        "tests/test_x.py::test_z FAILED                                      [100%]",
        "=== 1 failed, 2 passed in 0.5s ===",
    ]
    for shape in shapes:
        lines = ["2026-11-16T02:13:19.0000000Z " + shape, STALL_TEST_LINE]
        assert D._has_test_verdict(lines), shape
        assert D.classify(lines)[0] != "infra-likely", shape


def test_render_agrees_with_classify_when_the_verdict_is_outside_the_excerpt(tmp_path, monkeypatch):
    """The verdict line sits far below the excerpt window: render must still treat the test log line as test output."""
    log_lines = ["2026-11-16T02:13:%02d.0000000Z filler %d" % (i, i) for i in range(12)]
    log_lines.append(STALL_TEST_LINE)
    log_lines.append("2026-11-16T02:13:21.0000000Z ##[error]boom")
    log_lines += ["2026-11-16T02:13:22.0000000Z filler %d" % i for i in range(30)]
    log_lines.append("2026-11-16T02:13:59.0000000Z --- PASS: TestOther (0.00s)")
    monkeypatch.setattr(D, "evidence", lambda log, _job: ("s", log.splitlines(), False))
    fetch = FakeFetch({}, {"actions/jobs/1/logs": "\n".join(log_lines)})
    job = {"id": 1, "name": "J", "status": "completed", "conclusion": "failure", "steps": []}
    block, _gaps = D._focus(fetch, job, cache_dir=tmp_path)
    assert (block["category"], block["signature"]) == ("code-likely", "step-error"), block
    assert block["test_verdict"] is True
    assert not D._has_test_verdict(block["excerpt"])
    d = D._blank(1, 1, None)
    d["first_failure"] = block
    quoted = [ln for ln in D.render(d).splitlines() if "stalled past" in ln]
    assert quoted == [], quoted


def test_an_error_line_does_not_pull_an_infra_window_next_to_a_test_failure():
    """A stall just before `##[error]` is not quoted when a Go FAIL line is the verdict."""
    lines = [
        "2026-11-16T02:13:20.0000000Z --- FAIL: TestX (0.1s)",
        "2026-11-16T02:13:21.0000000Z ok  \texample.com/mod/a\t0.1s",
        "2026-11-16T02:13:21.1000000Z x",
        "2026-11-16T02:13:21.2000000Z x",
        "2026-11-16T02:13:21.3000000Z x",
        "2026-11-16T02:13:21.4000000Z x",
        "2026-11-16T02:13:21.5000000Z x",
        "2026-11-16T02:13:21.6000000Z x",
        "2026-11-16T02:13:21.7000000Z apt install of jq failed or stalled past 30s in all 3 attempts",
        "2026-11-16T02:13:22.0000000Z ##[error]Process completed with exit code 1.",
    ]
    assert D.classify(lines) == ("code-likely", "go-fail")
    quoted = "\n".join(D.excerpt(lines))
    assert "TestX" in quoted
    assert "stalled past" not in quoted


def test_a_real_stall_without_a_test_failure_stays_infra():
    """Control: the same stall text outside a test log line, and no FAIL line, is still the package-manager stall."""
    lines = [
        "2026-11-16T02:13:22.0000000Z apt install of qemu-system-x86 jq failed or stalled past 30s in all 3 attempts",
        "2026-11-16T02:13:22.1000000Z --- PASS: TestParseThinPoolStatus (0.00s)",
    ]
    assert D.classify(lines) == ("infra-likely", "pkg-install-stall")
    assert any("stalled past" in ln for ln in D.excerpt(lines))


PIN_RETRY = "2026-10-14T03:10:01.0000000Z ? Bitwarden CLI: attempt %d of 3 failed (%s), asking again in %d s"
PIN_NOT_COMPARED = (
    "2026-10-14T03:10:07.0000000Z \u2717 1 devcontainer pin(s) were NOT compared with upstream:",
    "2026-10-14T03:10:07.0000000Z   Bitwarden CLI (pinned 2026.9.0): GET api.github.com/repos/bitwarden/clients/releases -> %s, after 3 attempt(s)",
    "2026-10-14T03:10:07.0000000Z   UPSTREAM REACHABILITY FAILURE (api.github.com), not a stale pin and not a defect in the tree.",
    "2026-10-14T03:10:07.0000000Z ##[error]Process completed with exit code 1.",
)


@pytest.mark.parametrize(
    "what",
    [
        "HTTP 503",
        "HTTP 403 (rate limit, resets 2026-10-14T04:00:00.000Z)",
        "timeout after 15 s",
        "network error ECONNREFUSED",
        "network error ENOTFOUND",
    ],
)
def test_a_pin_gate_that_could_not_reach_upstream_is_infra_and_named(what):
    """The nightly red the 2026-10-13 ruling created: a pin freshness gate fails closed when upstream does not answer. Every status and error code it can print reads as `upstream-unreachable`, never as an unknown, as the Bitwarden secrets row (the pin's display name and a 5xx share a line) or as the generic network row."""
    lines = [
        PIN_RETRY % (1, what, 2),
        PIN_RETRY % (2, what, 4),
        *(ln.replace("%s", what) for ln in PIN_NOT_COMPARED),
    ]
    assert D.classify(lines) == ("infra-likely", "upstream-unreachable")
    assert "not a finding in the tree" in D.signature_label("upstream-unreachable")


@pytest.mark.parametrize(
    ("what", "unreachable"),
    [
        ("HTTP 404", False),
        ("HTTP 401", False),
        ("HTTP 403 (the token was refused)", False),
        ("HTTP 410", False),
        ("HTTP 408", True),
        ("HTTP 429 (rate limit)", True),
        ("HTTP 403 (rate limit, resets 2026-10-14T04:00:00.000Z)", True),
        ("HTTP 502", True),
    ],
)
def test_a_definite_answer_detail_line_is_not_an_unreachable_upstream(what, unreachable):
    """A pin gate's finding line that ends on a definite answer (a 404 the upstream gave in one attempt) is the host answering, not an outage: alone it must not read as `upstream-unreachable` (#d245e52c), while a transient status or a rate limit still does."""
    line = (
        "2026-10-14T03:10:07.0000000Z   cli-tool:opentofu: GET api.github.com/repos/opentofu/opentofu/releases -> %s, after 1 attempt(s)"
        % what
    )
    got = D.classify([line])
    assert (got == ("infra-likely", "upstream-unreachable")) is unreachable


def test_a_retry_that_cleared_before_a_stale_pin_is_not_an_infra_verdict():
    """Control for the retry-note exclusion: the retry succeeded, and the red is the stale pin. Without the exclusion the note's `Bitwarden ... 503` reads as `bitwarden-5xx` and outranks the finding."""
    lines = [
        PIN_RETRY % (1, "HTTP 503", 2),
        PIN_RETRY % (1, "network error ECONNRESET", 2),
        "2026-10-14T03:10:04.0000000Z \u2717 1 devcontainer pin(s) are behind upstream:",
        "2026-10-14T03:10:04.0000000Z   Bitwarden CLI: pinned 2026.9.0  ->  upstream 2026.10.0",
    ]
    assert D.classify(lines) == ("code-likely", "pin-stale")
    assert D.classify(lines[:2]) == ("unknown", "")


def test_a_stale_pin_beside_an_unreachable_one_reads_infra_and_still_shows_the_stale_pin():
    """The mixed case: one gate found a stale pin, another could not reach its upstream. An infra hit outranks every code hit by design, so the verdict is the infrastructure one, and the stale pin must stay visible in the excerpt so a re-run is not mistaken for a cure."""
    stale = "2026-10-14T03:10:04.0000000Z \u2717 1 devcontainer pin(s) are behind upstream:"
    unreachable = "2026-10-14T03:10:09.0000000Z \u2717 1 real-provider pin(s) were NOT compared with upstream:"
    lines = [stale, "2026-10-14T03:10:04.0000000Z   Bitwarden CLI: pinned 2026.9.0", unreachable]
    assert D.classify(lines) == ("infra-likely", "upstream-unreachable")
    shown = "\n".join(D.excerpt(lines))
    assert "pin(s) are behind upstream" in shown
    assert "NOT compared with upstream" in shown


EXTERNAL_NOT_COMPARED = {
    "check:actions": (
        "\u2717 1 action pin(s) were NOT compared with upstream:",
        "  actions/checkout (pinned v7.0.1): GET api.github.com/repos/actions/checkout/releases/latest -> HTTP 502, after 3 attempt(s)",
    ),
    "check:ci-external-links": (
        "\u2717 1 external link(s) were NOT compared with upstream:",
        "  https://example.org/a (docs/a.md:3): HEAD example.org/a -> timeout after 15 s, after 3 attempt(s)",
    ),
    "check:ci-dkim-notify": (
        "\u2717 1 DKIM notify DNS record(s) were NOT compared with upstream:",
        "  bounce-eu.notify.rediacc.com: MX bounce-eu.notify.rediacc.com -> DNS 8.8.8.8 ETIMEOUT, after 3 attempt(s)",
    ),
    "check:ci-go-deps": (
        "\u2717 1 Go dependency lookup(s) were NOT compared with upstream:",
        "  renet: go list -u -m -json all (proxy.golang.org) -> network error ECONNREFUSED, after 3 attempt(s)",
    ),
}


@pytest.mark.parametrize("gate", sorted(EXTERNAL_NOT_COMPARED))
def test_every_external_gate_unreachable_finding_is_infra(gate):
    """The four gates the 2026-10-14 ruling made hard on the nightly print the same two shapes. Each shape alone, header line or item line, reads as `upstream-unreachable`."""
    for line in EXTERNAL_NOT_COMPARED[gate]:
        got = D._sig_hit("2026-10-14T03:10:07.0000000Z " + line)
        assert got is not None, (gate, line)
        assert got[0] == "upstream-unreachable", (gate, line, got)


def test_a_broken_link_is_not_an_upstream_failure():
    """Control: a link whose host answered 404 is a finding in the tree, and its line must not read as an outage."""
    got = D._sig_hit("2026-10-14T03:10:07.0000000Z   BROKEN [404]: https://example.org/gone")
    assert got is None or got[0] != "upstream-unreachable", got


def test_the_retry_note_exclusion_is_what_keeps_that_verdict(monkeypatch):
    """The plant: with the exclusion switched off the same log reads as infrastructure, so the case above is testing the exclusion and not the row order."""
    monkeypatch.setattr(D, "RETRY_NOTE_RE", re.compile(r"(?!)"))
    assert D.classify([PIN_RETRY % (1, "HTTP 503", 2)]) == ("infra-likely", "bitwarden-5xx")


# OPERATOR-ONLY (agent/plans/PLAN-simple-two-tree-loop.md B6): a red no rerun fixes. Each shape is the line a real refusal prints, and the 429 and 403 controls stay infrastructure, since a throttle IS retried.
@pytest.mark.parametrize(
    ("lines", "want"),
    [
        (
            [
                "##[group]Run npm run check:ci-pins",
                "gh: Bad credentials (HTTP 401)",
                "Error: gh api exited 1",
                "##[error]Process completed with exit code 1.",
            ],
            ("operator-only", "auth-401"),
        ),
        (
            ["curl: (22) The requested URL returned error: 401 Unauthorized"],
            ("operator-only", "auth-401"),
        ),
        (
            [
                "Error: The CLOUDFLARE_API_TOKEN secret has expired",
                "read tcp 10.0.0.1:443: read: ECONNRESET",
            ],
            ("operator-only", "secret-expired"),
        ),
        (
            ["Error: 402 Payment Required: credit balance is too low"],
            ("operator-only", "billing-refused"),
        ),
        (
            ["error pulling image: 429 Too Many Requests", "Error: pull failed"],
            ("infra-likely", "registry-refused"),
        ),
        (
            ["unexpected status code 403 from registry"],
            ("infra-likely", "registry-refused"),
        ),
    ],
)
def test_operator_only_ranks_ahead_of_infra_and_a_429_stays_infra(lines, want):
    assert D.classify(lines) == want


def test_operator_only_is_a_declared_category_ahead_of_infra():
    assert "operator-only" in D.CATEGORIES
    assert D.CATEGORIES.index("operator-only") < D.CATEGORIES.index("infra-likely")


def test_a_401_inside_go_test_output_is_not_the_operators():
    """A `t.Logf` line in a log with a test verdict is what a test chose to print: an auth test asserting a 401 must not read as a refused credential."""
    lines = [
        "    auth_test.go:41: got HTTP 401 as expected",
        "--- FAIL: TestRenew (0.01s)",
    ]
    assert D.classify(lines) == ("code-likely", "go-fail")


@pytest.mark.parametrize(
    ("name", "category", "sid"),
    [
        ("synthetic_cdn_403.log", "infra-likely", "registry-refused"),
        ("synthetic_bitwarden_5xx.log", "infra-likely", "bitwarden-5xx"),
        ("synthetic_runner_shutdown.log", "infra-likely", "runner-lost"),
        ("synthetic_code_failure.log", "code-likely", "go-fail"),
    ],
)
def test_synthetic_logs_classify(name, category, sid):
    lines = (FIX / name).read_text(encoding="utf-8").splitlines()
    assert D.classify(lines) == (category, sid)
    ex = D.excerpt(lines)
    assert ex
    assert len(ex) <= 3 * 8 + 2
    assert all(len(ln) <= 200 for ln in ex)


def test_excerpt_limits():
    lines = [
        "2026-01-01T00:00:%02d.0Z Error: boom %d %s" % (i % 60, i, "x" * 300) for i in range(40)
    ]
    ex = D.excerpt(lines)
    windows = "\n".join(ex).split("\n--\n")
    assert len(windows) <= 3
    assert all(len(w.splitlines()) <= 8 for w in windows)
    assert all(len(ln) <= 200 for ln in ex)


def test_sanitize_redacts_tokens_and_keeps_prose():
    raw = "token ghp_abcdefghijklmnopqrstuvwxyz0123 and https://user:hunter2@example.com/x ok"
    out = D.sanitize(raw)
    assert "ghp_" not in out
    assert "hunter2" not in out
    assert out.endswith("ok")
    assert D.sanitize("The operation was canceled.") == "The operation was canceled."


def test_fixtures_carry_no_secret_shapes():
    for path in sorted(FIX.iterdir()):
        text = path.read_text(encoding="utf-8")
        assert D.sanitize(text) == text, "%s carries a secret-shaped string" % path.name


def test_schema_keys_are_the_contract():
    d = D._blank(1, 1, None)
    assert set(d) == {
        "schema",
        "generator",
        "generated_at",
        "head_sha",
        "run_id",
        "attempt",
        "workflow",
        "conclusion",
        "verdict",
        "cause",
        "first_failure",
        "jobs",
        "also_failed",
        "attempts",
        "gaps",
        "next",
    }


def test_the_failing_step_ends_at_its_own_exit_line():
    """Job 110735213399 (Quality / Branch): the next step's opening lines shared the failing step's last second."""
    job = {
        "steps": [
            {
                "name": "Plan implementation clock",
                "conclusion": "failure",
                "started_at": "2026-10-02T06:38:14Z",
                "completed_at": "2026-10-02T06:39:11Z",
            },
        ]
    }
    log = (
        "2026-10-02T06:38:20.0Z   P-A1 OPEN BOXES: 1 plan(s) carry open boxes\n"
        "2026-10-02T06:39:11.2036718Z ::finding::P-A1:b7ac548bf529\n"
        "2026-10-02T06:39:11.2364048Z ##[error]Process completed with exit code 1.\n"
        "2026-10-02T06:39:11.2417592Z ##[group]Run npm run check:ci-plan-record\n"
    )
    step, lines = D.failing_step_slice(log, job)
    assert step == "Plan implementation clock"
    assert lines[-1].endswith("exit code 1.")
    assert D.classify(lines) == ("code-likely", "gate-finding")


def test_history_says_when_a_run_could_not_be_read():
    runs = {
        "workflow_runs": [
            {
                "id": 1,
                "head_branch": "b",
                "head_sha": "a" * 40,
                "run_attempt": 1,
                "status": "completed",
            },
            {
                "id": 2,
                "head_branch": "b",
                "head_sha": "b" * 40,
                "run_attempt": 1,
                "status": "completed",
            },
        ]
    }
    jobs = {"total_count": 1, "jobs": [{"id": 9, "name": "J", "conclusion": "success"}]}
    rows = D.history(
        FakeFetch({"actions/workflows/ci.yml/runs": runs, "actions/runs/2/jobs": jobs}), "J"
    )
    assert [r["conclusion"] for r in rows] == ["unreadable", "success"]


def test_history_lists_unfiltered_and_skips_runs_still_in_flight():
    """FIRES-if-unfixed: MEASURED 2026-10-07 -- `runs?status=completed` answered 0930-1 runs from a week earlier while that day's runs existed, so the request carries no status filter and an in-flight run is skipped here."""
    runs = {
        "workflow_runs": [
            {
                "id": 3,
                "head_branch": "b",
                "head_sha": "c" * 40,
                "run_attempt": 1,
                "status": "in_progress",
            },
            {
                "id": 2,
                "head_branch": "b",
                "head_sha": "b" * 40,
                "run_attempt": 1,
                "status": "completed",
            },
        ]
    }
    jobs = {"total_count": 1, "jobs": [{"id": 9, "name": "J", "conclusion": "failure"}]}
    fetch = FakeFetch({"actions/workflows/ci.yml/runs": runs, "actions/runs/2/jobs": jobs})
    rows = D.history(fetch, "J")
    assert [(r["run_id"], r["conclusion"]) for r in rows] == [(2, "failure")]
    assert "status=" not in fetch.calls[0], fetch.calls[0]
    assert "actions/runs/3/jobs" not in fetch.calls


def test_history_passes_over_skipped_jobs():
    """FIRES-if-unfixed: MEASURED 2026-10-30 -- five reruns of 403f47b9 skipped `CD Preflight`, and `--history` answered five `skipped` rows with no duration instead of the job's last real run."""
    runs = {
        "workflow_runs": [
            {
                "id": i,
                "head_branch": "main",
                "head_sha": str(i) * 40,
                "run_attempt": 1,
                "status": "completed",
            }
            for i in (3, 2, 1)
        ]
    }
    skipped = {"total_count": 1, "jobs": [{"id": 8, "name": "J", "conclusion": "skipped"}]}
    ran = {
        "total_count": 1,
        "jobs": [
            {
                "id": 9,
                "name": "J",
                "conclusion": "success",
                "started_at": "2026-10-30T10:00:00Z",
                "completed_at": "2026-10-30T10:01:30Z",
            }
        ],
    }
    fetch = FakeFetch(
        {
            "actions/workflows/ci.yml/runs": runs,
            "actions/runs/3/jobs": skipped,
            "actions/runs/2/jobs": skipped,
            "actions/runs/1/jobs": ran,
        }
    )
    passed: dict[str, int] = {}
    rows = D.history(fetch, "J", passed=passed)
    assert [(r["run_id"], r["conclusion"], r["s"]) for r in rows] == [(1, "success", 90)]
    assert passed["skipped"] == 2


def _hist_runs(ids):
    return {
        "workflow_runs": [
            {
                "id": i,
                "head_branch": "b",
                "head_sha": str(i) * 40,
                "run_attempt": 1,
                "status": "completed",
            }
            for i in ids
        ]
    }


class _SlowFetch(FakeFetch):
    """Every jobs read advances a fake clock by `step` seconds."""

    def __init__(self, routes, clock, step):
        super().__init__(routes)
        self.clock, self.step = clock, step

    def json(self, path):
        if "/jobs" in path:
            self.clock.t += self.step
        return super().json(path)


class _Clock:
    t = 0.0

    def __call__(self):
        return self.t


def test_history_budget_stops_a_slow_scan_and_counts_the_unread_runs():
    """FIRES-if-unfixed: MEASURED 2026-12-05 -- `--history "Windows / Windows lane"` read 30 runs at ~17 s each and printed nothing for 150 s."""
    ids = list(range(10, 0, -1))
    other = {"total_count": 1, "jobs": [{"id": 1, "name": "other", "conclusion": "success"}]}
    routes = {"actions/workflows/ci.yml/runs": _hist_runs(ids)}
    routes.update({"actions/runs/%d/jobs" % i: other for i in ids})
    clock = _Clock()
    passed: dict[str, int] = {}
    rows = D.history(_SlowFetch(routes, clock, 17), "J", passed=passed, budget=50, clock=clock)
    assert rows == []
    assert passed["expired"] == 1
    assert (passed["read"], passed["unread"]) == (3, 7)


def test_history_absent_job_reads_every_run_and_does_not_expire():
    ids = [3, 2, 1]
    other = {"total_count": 1, "jobs": [{"id": 1, "name": "other", "conclusion": "success"}]}
    routes = {"actions/workflows/ci.yml/runs": _hist_runs(ids)}
    routes.update({"actions/runs/%d/jobs" % i: other for i in ids})
    passed: dict[str, int] = {}
    assert D.history(FakeFetch(routes), "J", passed=passed, budget=90) == []
    assert (passed["read"], passed["unread"], passed["expired"]) == (3, 0, 0)


def test_history_fast_reader_streams_each_row_unchanged():
    """Control: inside the budget the rows are the same as without one, and `on_row` sees each as it is found."""
    ids = [3, 2, 1]
    ran = {"total_count": 1, "jobs": [{"id": 9, "name": "J", "conclusion": "success"}]}
    routes = {"actions/workflows/ci.yml/runs": _hist_runs(ids)}
    routes.update({"actions/runs/%d/jobs" % i: ran for i in ids})
    seen: list[Any] = []
    passed: dict[str, int] = {}
    rows = D.history(FakeFetch(routes), "J", passed=passed, budget=90, on_row=seen.append)
    assert [r["run_id"] for r in rows] == [3, 2, 1] == [r["run_id"] for r in seen]
    assert rows == D.history(FakeFetch(routes), "J")
    assert passed["expired"] == 0


# ---- main push run 37394654719 (2026-10-06): the root cause, not the sentinel -----------
#
# PR #595 merged as 185fde683 on a green PR run; Console CI on main then stopped Validate Promotion twice. Attempt 1: the Watchdog Monitor (gen 6, run 37398501382) cancelled the pipeline on `CI BUDGET VIOLATION: 'Validate Promotion' ran 15.0m (budget 15m)`. Attempt 2 (the failed jobs re-run): GitHub's own `timeout-minutes: 15` killed the job after every step had passed, then CI Complete and Pipeline Sentinel
# failed reporting it. `--why` named Pipeline Sentinel, said `-> cancelled`, `category: unknown`, and never mentioned attempt 1. The fixtures are those answers, trimmed to the fields read (steps kept only for the jobs that did not pass).

MAIN_RUN = 37394654719
MAIN_HEAD = "e6fc817f6696f56511d73223d4be30b3c64d0ab1"
VP_A1, VP_A2 = 112056552771, 112061625885


def main_routes(**over):
    routes = {
        "actions/runs/%s" % MAIN_RUN: _load("run_37394654719_attempt2.json"),
        "actions/runs/%s/attempts/1" % MAIN_RUN: _load("run_37394654719_attempt1.json"),
        "actions/runs/%s/attempts/2" % MAIN_RUN: _load("run_37394654719_attempt2.json"),
        "actions/runs/%s/attempts/1/jobs" % MAIN_RUN: _load("jobs_37394654719_attempt1.json"),
        "actions/runs/%s/attempts/2/jobs" % MAIN_RUN: _load("jobs_37394654719_attempt2.json"),
        "actions/runs": _load("runs_head_e6fc817f.json"),
        "actions/runs/37398501382/jobs": _load("watchdog_jobs_37398501382.json"),
        "check-runs/112060087586/annotations": _load("annotations_112060087586.json"),
        "check-runs/%s/annotations" % VP_A1: _load("annotations_112056552771.json"),
        "check-runs/%s/annotations" % VP_A2: _load("annotations_112061625885.json"),
    }
    routes.update(over)
    return routes


def test_main_run_attempt_2_names_the_cancelled_root_cause_not_the_sentinel(tmp_path):
    d = D.diagnose(FakeFetch(main_routes()), MAIN_RUN, cache_dir=tmp_path)
    assert d["verdict"] == "red", (
        "CI Complete failed, so the run is red whatever GitHub's run conclusion"
    )
    assert d["conclusion"] == "cancelled"
    ff = d["first_failure"]
    assert (ff["name"], ff["job_id"], ff["conclusion"]) == (
        "Validate Promotion",
        VP_A2,
        "cancelled",
    )
    assert d["cause"]["kind"] == "timeout-kill", d["cause"]
    assert d["cause"]["job"] == "Validate Promotion"
    assert ff["category"] == "timeout-cancel"
    assert d["jobs"] == {"failure": 2, "cancelled": 1}
    assert d["also_failed"] == [], (
        "CI Complete and Pipeline Sentinel report the root; they are not more of it"
    )
    assert d["next"] == ".ci/scripts/ci/ci-trace.py --job %s --errors" % VP_A2
    text = D.render(d)
    head = text.splitlines()[0]
    assert head.startswith("RED  Console CI run %s attempt 2 @ e6fc817f -> " % MAIN_RUN), head
    assert "run cancelled; jobs: 2 failure, 1 cancelled" in head
    assert "Pipeline Sentinel" not in text
    assert "category: timeout-cancel" in text
    assert "hit its timeout-minutes (15m0s)" in text


def test_main_run_attempt_2_summarises_attempt_1_and_the_repeat(tmp_path):
    d = D.diagnose(FakeFetch(main_routes()), MAIN_RUN, cache_dir=tmp_path)
    assert d["attempts"] == [
        {
            "attempt": 1,
            "conclusion": "cancelled",
            "root": "Validate Promotion",
            "root_conclusion": "cancelled",
        }
    ]
    assert (
        "other attempts: a1 cancelled (Validate Promotion cancelled) -- the same job in every attempt"
        in D.render(d)
    )
    # Control: a single-attempt run makes no attempt reads and prints no attempts line.
    one = dict(_load("run_37394654719_attempt2.json"), run_attempt=1)
    routes = main_routes(**{"actions/runs/%s" % MAIN_RUN: one})
    routes["actions/runs/%s/attempts/1/jobs" % MAIN_RUN] = _load("jobs_37394654719_attempt2.json")
    fetch = FakeFetch(routes)
    d1 = D.diagnose(fetch, MAIN_RUN, cache_dir=tmp_path)
    assert d1["attempts"] == []
    assert "other attempts" not in D.render(d1)
    assert not any(c.startswith("actions/runs/%s/attempts/2" % MAIN_RUN) for c in fetch.calls)


def test_main_run_attempt_1_is_the_watchdog_budget_and_names_attempt_2(tmp_path):
    d = D.diagnose(FakeFetch(main_routes()), MAIN_RUN, attempt=1, cache_dir=tmp_path)
    assert d["verdict"] == "cancelled", (
        "nothing failed in attempt 1: the watchdog stopped the run first"
    )
    assert d["cause"]["kind"] == "watchdog-budget"
    assert d["cause"]["watchdog_run"] == 37398501382
    assert d["first_failure"]["job_id"] == VP_A1
    assert d["first_failure"]["category"] == "watchdog-cancel"
    assert [a["attempt"] for a in d["attempts"]] == [2], (
        "an explicit older attempt still names the newer one"
    )


def test_planted_old_aggregator_list_makes_the_sentinel_the_root(tmp_path, monkeypatch):
    """PLANTED RED for fix (a): with the pre-fix aggregator list and the failure-only root rule, the same fixtures name Pipeline Sentinel again, so the assertion above is load-bearing."""
    monkeypatch.setattr(D, "AGGREGATORS", D.WATCHDOG_EXCLUDED)
    monkeypatch.setattr(D, "ROOT_CONCLUSIONS", D.FAIL_CONCLUSIONS)
    d = D.diagnose(FakeFetch(main_routes()), MAIN_RUN, cache_dir=tmp_path)
    assert d["first_failure"]["name"] == "Pipeline Sentinel"


def test_planted_no_cancel_category_reads_unknown(tmp_path, monkeypatch):
    """PLANTED RED for fix (c): without the cancel-cause mapping the stopped job reads `unknown`, the pre-fix answer."""
    monkeypatch.setattr(D, "CANCEL_CATEGORIES", {})
    d = D.diagnose(FakeFetch(main_routes()), MAIN_RUN, cache_dir=tmp_path)
    assert d["first_failure"]["category"] == "unknown"


def test_cancel_category_never_overrides_a_log_signature_or_another_jobs_cause():
    job = {"name": "Validate Promotion", "conclusion": "cancelled"}
    budget = {"kind": "watchdog-budget", "job": "Validate Promotion"}
    assert D.cancel_category(job, budget, "unknown") == "watchdog-cancel"
    # The log said why the job ran long (run 36953549081's slow renet setup): that deeper answer stays.
    assert D.cancel_category(job, budget, "infra-likely") == "infra-likely"
    # A budget violation of a DIFFERENT job does not explain this one.
    assert D.cancel_category(job, dict(budget, job="Other"), "unknown") == "unknown"
    # A failed job is not a stopped one.
    assert D.cancel_category(dict(job, conclusion="failure"), budget, "unknown") == "unknown"
    assert D.cancel_category(job, {"kind": "superseded", "job": None}, "unknown") == "unknown"


# ---- a shutdown-signal log is a run cancel when the run was cancelled -------------

SHUTDOWN_TAIL = "job_112840911365_shutdown_tail.log"
WATCHDOG_CANCEL = [
    {
        "title": "Watchdog: pipeline-cancelled",
        "message": 'Pipeline cancelled by the watchdog: Job failed: "Quality / Submodule Branches"',
    }
]


def _shutdown_texts():
    log = (FIX / SHUTDOWN_TAIL).read_text(encoding="utf-8")
    # The diagnosis focuses the longest cancelled job, whichever of the run's E2E legs that is.
    return {
        "actions/jobs/%s/logs" % j["id"]: log
        for j in _load("jobs_36953549081_attempt1.json")["jobs"]
    }


def test_shutdown_log_of_a_watchdog_cancelled_run_is_not_runner_lost(tmp_path):
    """Run 37633980671: the watchdog cancelled the run and GitHub printed the runner-shutdown message into the job."""
    routes = real_routes(**{"check-runs/110680194371/annotations": WATCHDOG_CANCEL})
    d = D.diagnose(FakeFetch(routes, _shutdown_texts()), RUN, attempt=1, cache_dir=tmp_path)
    assert d["cause"]["kind"] == "watchdog-failure"
    assert d["first_failure"]["category"] == "watchdog-cancel", d["first_failure"]
    assert d["first_failure"]["signature"] == ""
    assert "runner-lost" not in D.render(d)


def test_shutdown_log_with_no_cancel_evidence_stays_runner_lost(tmp_path):
    """Control: the same log and job, but no watchdog run and no annotation, is a lost runner."""
    routes = real_routes(
        **{
            "actions/runs": {"workflow_runs": []},
            "check-runs/%s/annotations" % JOB: [],
        }
    )
    d = D.diagnose(FakeFetch(routes, _shutdown_texts()), RUN, attempt=1, cache_dir=tmp_path)
    assert d["first_failure"]["category"] == "infra-likely"
    assert d["first_failure"]["signature"] == "runner-lost"


def test_cancel_reclassify_only_rewrites_runner_lost_and_only_for_run_cancels():
    job = {"name": "Quality / Static", "conclusion": "cancelled"}
    wd = {"kind": "watchdog-failure", "job": None}
    assert D.cancel_reclassify(job, wd, "infra-likely", "runner-lost") == ("watchdog-cancel", "")
    manual = {"kind": "manual", "job": None}
    assert D.cancel_reclassify(job, manual, "infra-likely", "runner-lost") == ("manual-cancel", "")
    assert D.cancel_reclassify(job, None, "infra-likely", "runner-lost") == (
        "infra-likely",
        "runner-lost",
    )
    assert D.cancel_reclassify(job, {"kind": "unknown"}, "infra-likely", "runner-lost") == (
        "infra-likely",
        "runner-lost",
    )
    # Another infra signature is a deeper answer than the cancel.
    assert D.cancel_reclassify(job, wd, "infra-likely", "slow-setup") == (
        "infra-likely",
        "slow-setup",
    )
    # A failed job is not a stopped one.
    failed = dict(job, conclusion="failure")
    assert D.cancel_reclassify(failed, wd, "infra-likely", "runner-lost") == (
        "infra-likely",
        "runner-lost",
    )


def test_watchdog_that_predates_a_carried_over_job_is_found_through_since():
    """Job 112840911365 started in attempt 1 and is listed under attempt 2, which began after the watchdog run."""
    run = dict(
        _load("run_36953549081_attempt1.json"),
        run_started_at="2026-10-02T03:00:00Z",
        updated_at="2026-10-02T03:30:00Z",
    )
    routes = real_routes(**{"check-runs/110680194371/annotations": WATCHDOG_CANCEL})
    fetch = FakeFetch(routes)
    assert D.cancel_cause(fetch, run, jobs=[])["kind"] != "watchdog-failure"
    early = dict(the_job(), started_at="2026-10-02T02:30:00Z")
    got = D.cancel_cause(fetch, run, jobs=[], focus=early)
    assert got["kind"] == "watchdog-failure", got


def test_conclusion_text_adds_counts_only_when_they_disagree():
    assert D._conclusion_text({"conclusion": "failure", "jobs": {"failure": 3}}) == "failure"
    assert D._conclusion_text({"conclusion": "success", "jobs": {}}) == "success"
    assert (
        D._conclusion_text({"conclusion": "cancelled", "jobs": {"failure": 2, "cancelled": 1}})
        == "run cancelled; jobs: 2 failure, 1 cancelled"
    )


def test_a_red_run_names_every_other_failed_root():
    """Nightly run 37273046804 failed Quality / Content and Quality / Security; `--why` named the first and hid the second."""
    jobs = [
        {
            "id": 1,
            "name": "Quality / Content",
            "conclusion": "failure",
            "completed_at": "2026-10-05T06:36:15Z",
        },
        {
            "id": 2,
            "name": "Quality / Security",
            "conclusion": "failure",
            "completed_at": "2026-10-05T06:37:00Z",
        },
        {
            "id": 3,
            "name": "CI Complete",
            "conclusion": "failure",
            "completed_at": "2026-10-05T07:00:00Z",
        },
    ]
    run = {
        "id": 9,
        "name": "Console CI",
        "status": "completed",
        "conclusion": "failure",
        "run_attempt": 1,
        "head_sha": "c" * 40,
    }
    fetch = FakeFetch({"actions/runs/9": run, "actions/runs/9/attempts/1/jobs": {"jobs": jobs}})
    d = D.diagnose(fetch, 9)
    assert d["first_failure"]["name"] == "Quality / Content"
    assert d["also_failed"] == ["Quality / Security"]
    assert "  also failed: Quality / Security" in D.render(d)


def test_a_reraising_step_widens_the_evidence_to_earlier_steps():
    """Housekeeping run 37294996911: the failing step only re-raised an earlier `continue-on-error` step, so its own slice held the exit line alone."""
    job = {
        "steps": [
            {
                "name": "Check",
                "conclusion": "success",
                "started_at": "2026-10-05T10:11:00Z",
                "completed_at": "2026-10-05T10:16:20Z",
            },
            {
                "name": "Fail the job when the check failed",
                "conclusion": "failure",
                "started_at": "2026-10-05T10:16:29Z",
                "completed_at": "2026-10-05T10:16:29Z",
            },
        ]
    }
    log = (
        "2026-10-05T10:16:17.0Z ##[error]budget check: 3 units over their limit\n"
        "2026-10-05T10:16:29.6Z ##[error]Process completed with exit code 1.\n"
        "2026-10-05T10:16:32.0Z Post job cleanup.\n"
    )
    step, lines, widened = D.evidence(log, job)
    assert step == "Fail the job when the check failed"
    assert widened is True
    assert D.classify(lines) == ("code-likely", "step-error")
    assert lines[-1].endswith("exit code 1."), "never past the failing step's own end"
    # Control: a step whose own slice carries evidence is not widened.
    own = log.replace("10:16:17.0Z ##[error]budget", "10:16:29.1Z ##[error]budget")
    _step, _lines, widened = D.evidence(own, job)
    assert widened is False


def test_aggregators_cover_every_job_downstream_of_ci_complete():
    """THE PIN. Every Console CI job whose `needs:` holds ci-complete reports CI Complete's result, so it can never be a root cause; a new one must join DOWNSTREAM_JOBS or this fails."""

    ci = workflows.parse(
        (D.REPO_ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    )
    downstream = []
    for key, job in (ci.get("jobs") or {}).items():
        needs = job.get("needs") or []
        needs = [needs] if isinstance(needs, str) else needs
        if "ci-complete" in needs or key == "ci-complete":
            downstream.append(job.get("name") or key)
    assert {"CI Complete", "Pipeline Sentinel", "Finalize Release Sentinel", "PR Labels"} <= set(
        downstream
    )
    for name in downstream:
        assert D._aggregator(name), name
    # Control: the jobs CI Complete aggregates stay root-cause candidates.
    for name in ("Validate Promotion", "Review Gate", "Quality / Code"):
        assert not D._aggregator(name), name


def test_a_root_never_given_a_runner_is_attributed_from_its_own_annotation():
    """PR run 37361706365 (2026-10-05, an Actions incident): Quality / Pytest (2/3) was cancelled at 25 min with `The job was not acquired by Runner of type hosted even after multiple attempts`, before any failure; the cause read `unknown` because only the three LONGEST cancelled jobs' annotations were read, and those were E2E legs cancelled behind it."""
    pytest_job = {
        "id": 11,
        "name": "Quality / Pytest (2/3)",
        "conclusion": "cancelled",
        "started_at": "2026-10-05T19:15:33Z",
        "completed_at": "2026-10-05T19:40:50Z",
    }
    e2e = [
        {
            "id": 20 + i,
            "name": "Tests + Infra / E2E Workers (x, %d/8)" % i,
            "conclusion": "cancelled",
            "started_at": "2026-10-05T19:15:34Z",
            "completed_at": "2026-10-05T20:11:0%dZ" % i,
        }
        for i in range(3)
    ]
    late_fail = {
        "id": 30,
        "name": "OPS Tests / OPS Check (windows-amd64)",
        "conclusion": "failure",
        "started_at": "2026-10-05T19:43:51Z",
        "completed_at": "2026-10-05T19:45:10Z",
    }
    jobs = [late_fail, *e2e, pytest_job]
    run = {
        "id": 8,
        "name": "Console CI",
        "status": "completed",
        "conclusion": "cancelled",
        "run_attempt": 1,
        "head_sha": "d" * 40,
    }
    note = [
        {
            "title": "",
            "message": "The job was not acquired by Runner of type hosted even after multiple attempts",
        }
    ]
    routes = {
        "actions/runs/8": run,
        "actions/runs/8/attempts/1/jobs": {"jobs": jobs},
        "actions/runs": {"workflow_runs": []},
        "check-runs/11/annotations": note,
    }
    d = D.diagnose(FakeFetch(routes), 8)
    assert d["verdict"] == "red"
    assert d["first_failure"]["name"] == "Quality / Pytest (2/3)", "it stopped first"
    assert d["cause"]["kind"] == "runner-not-acquired", d["cause"]
    assert d["first_failure"]["category"] == "infra-likely"
    assert d["also_failed"] == ["OPS Tests / OPS Check (windows-amd64)"]
    # PLANTED: without `focus`, the pre-fix read of the three longest cancelled jobs finds nothing.
    assert D.cancel_cause(FakeFetch(routes), run, jobs=jobs)["kind"] == "unknown"


# ---- github-api-5xx: job 112158906504 (run 37429940875) ----------------------------


def _budget_freshness_job():
    return {
        "id": 112158906504,
        "name": "Quality / Security",
        "status": "completed",
        "conclusion": "failure",
        "started_at": "2026-10-06T07:50:00Z",
        "completed_at": "2026-10-06T07:55:33Z",
        "steps": [
            {
                "name": "CI time budget freshness",
                "status": "completed",
                "conclusion": "failure",
                "started_at": "2026-10-06T07:53:28Z",
                "completed_at": "2026-10-06T07:55:29Z",
            }
        ],
    }


def test_github_api_5xx_is_an_infra_category_on_the_real_job(tmp_path):
    """The recorded log (read through `--job 112158906504 --log`, trimmed to the failing step) ends on `gh: Server Error (HTTP 502)`; it read `category: unknown`."""
    log = (FIX / "job_112158906504_budget_freshness.log").read_text(encoding="utf-8")
    assert "gh: Server Error (HTTP 502)" in log
    job = _budget_freshness_job()
    fetch = FakeFetch({}, {"actions/jobs/112158906504/logs": log})
    block, _gaps = D._focus(fetch, job, cache_dir=tmp_path)
    assert block["category"] == "infra-likely", block
    assert block["signature"] == "github-api-5xx", block
    assert D.signature_label("github-api-5xx")


def test_a_nightly_run_on_the_same_head_does_not_supersede_a_push_run(tmp_path):
    """Live on 2026-10-06 `--run 37394654719 --why` read `superseded by run 37428263878`: the 07:12 nightly (event `schedule`) on the same head e6fc817f. The recorded head listing predates it, so it is added here."""
    runs = _load("runs_head_e6fc817f.json")
    nightly = {
        "id": 37428263878,
        "name": "Console CI",
        "event": "schedule",
        "created_at": "2026-10-06T07:12:48Z",
        "run_attempt": 1,
    }
    routes = main_routes(
        **{"actions/runs": dict(runs, workflow_runs=[nightly, *runs["workflow_runs"]])}
    )
    d = D.diagnose(FakeFetch(routes), MAIN_RUN, cache_dir=tmp_path)
    assert d["cause"]["kind"] == "timeout-kill", d["cause"]
    # Control: a newer PUSH run of the same workflow on the head still supersedes.
    newer = dict(nightly, event="push")
    routes = main_routes(
        **{"actions/runs": dict(runs, workflow_runs=[newer, *runs["workflow_runs"]])}
    )
    d = D.diagnose(FakeFetch(routes), MAIN_RUN, cache_dir=tmp_path)
    assert d["cause"]["kind"] == "superseded", d["cause"]


# ---- GhFetcher transient retry (PLAN-gh-retry G8) ----------------------------------


class _Proc:
    def __init__(self, rc, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


def _fetcher_with(monkeypatch, replies, **kw):
    calls: list = []
    naps: list = []

    def fake_run(argv, **_kw):
        calls.append(argv)
        return replies[min(len(calls), len(replies)) - 1]

    monkeypatch.setattr(D.subprocess, "run", fake_run)
    return D.GhFetcher("o/r", sleep=naps.append, **kw), calls, naps


def test_ghfetcher_retries_a_502_once_then_succeeds(monkeypatch):
    f, calls, naps = _fetcher_with(
        monkeypatch, [_Proc(1, err="gh: Server Error (HTTP 502)"), _Proc(0, out='{"a": 1}')]
    )
    assert f.json("actions/runs/1/jobs") == ({"a": 1}, "")
    assert len(calls) == 2
    assert naps == [5.0]


def test_ghfetcher_bounded_policy_pauses_the_short_interval(monkeypatch):
    f, _calls, naps = _fetcher_with(
        monkeypatch,
        [_Proc(1, err="HTTP 503"), _Proc(0, out="{}")],
        attempts=2,
        pause=2,
    )
    assert f.json("x")[1] == ""
    assert naps == [2]


def test_ghfetcher_persistent_502_reads_unreadable_after_the_retries(monkeypatch):
    f, calls, naps = _fetcher_with(monkeypatch, [_Proc(1, err="gh: Server Error (HTTP 502)")])
    data, err = f.json("x")
    assert data is None
    assert "502" in err
    assert len(calls) == 3
    assert naps == [5.0, 15.0]


def test_ghfetcher_bounded_persistent_502_makes_two_calls_one_pause(monkeypatch):
    f, calls, naps = _fetcher_with(monkeypatch, [_Proc(1, err="HTTP 502")], attempts=2, pause=2)
    assert f.json("x")[0] is None
    assert len(calls) == 2
    assert naps == [2]


def test_ghfetcher_404_is_one_call_and_no_pause(monkeypatch):
    f, calls, naps = _fetcher_with(monkeypatch, [_Proc(1, err="gh: Not Found (HTTP 404)")])
    assert f.json("x")[0] is None
    assert len(calls) == 1
    assert naps == []


def test_span_of_a_job_cancelled_before_it_ran_is_no_duration():
    """FIRES-if-unfixed: run 37633980671 a2 (2026-10-07) carried started_at after completed_at, and `--history` printed "-7m40s"."""
    assert D._span("2026-10-07T14:20:00Z", "2026-10-07T14:12:20Z") is None
    assert D._span("2026-10-07T14:12:20Z", "2026-10-07T14:20:00Z") == 460


# The excerpt of run 42182422300's Security job (job 127846206473), PLAN-health-checks-local N6 / F11. The Bitwarden fetch SUCCEEDED; the only line that names `bws` beside a three-digit 5xx number is a gate's own success line, where 520 is a COUNT of `env.BWS_*` reads. The exit 1 came from `npm audit`'s allowlist check.
SECURITY_AUDIT_RUN = [
    "2026-11-06T10:37:29.7286673Z Authenticating with Bitwarden...",
    "2026-11-06T10:37:56.4608282Z ✓ bws map: 151 secret(s) mapped, 27 caller file(s) all resolve (floor 19), 520 env.BWS_* read(s) each supplied by a fetch above it",
    "2026-11-06T10:38:40.2847563Z → Auditing production dependencies (no allowlist for new advisories)",
    "2026-11-06T10:38:40.7338308Z ✓ No production vulnerabilities",
    "2026-11-06T10:38:40.7338877Z → Auditing all dependencies (allowlist for dev-only)",
    "2026-11-06T10:38:42.2973717Z ✗ Stale allowlist entry: 1244012 does not appear in audit-report.json",
    "2026-11-06T10:38:42.2976464Z ✗ Allowlist problems found \u2014 see errors above: an entry either has an available fix without a BLOCKER annotation, or is stale",
    "2026-11-06T10:38:42.3172227Z ##[error]Process completed with exit code 1.",
]


def test_an_npm_audit_exit_after_successful_bitwarden_lines_is_the_audit_finding():
    """The current classifier read the count `520` on the bws success line as an HTTP 5xx and called the job infrastructure, so a re-run was advised for a red that is a stale allowlist entry in the tree."""
    assert D.classify(SECURITY_AUDIT_RUN) == ("code-likely", "audit-finding")
    assert "allowlist" in D.signature_label("audit-finding")


def test_a_success_marked_line_alone_is_no_signature_hit():
    """Control on the cause: the success-marked line alone is no hit, so the verdict does not depend on the audit row outranking it."""
    assert D._sig_hit(SECURITY_AUDIT_RUN[1]) is None
    assert D.classify(SECURITY_AUDIT_RUN[:2]) == ("unknown", "")


def test_a_line_with_a_pass_mark_and_a_failure_mark_is_still_read():
    line = "2026-11-06T10:38:42.0Z \u2713 No production vulnerabilities \u2717 Stale allowlist entry: 1 is stale"
    assert D._sig_hit(line) is not None
    assert D.classify([line]) == ("code-likely", "audit-finding")


def test_the_pass_part_of_a_mixed_line_is_not_read_but_its_failure_part_is():
    """A pass mark followed by a failure mark reads from the failure mark: the 520 count in the pass part is no Bitwarden 5xx, the stale allowlist entry after it is the finding."""
    line = (
        "2026-11-06T10:38:42.0Z \u2713 bws map: 520 env.BWS_* read(s) each supplied "
        "\u2717 Stale allowlist entry: 1 is stale"
    )
    assert D.classify([line]) == ("code-likely", "audit-finding")
    count_only = "2026-11-06T10:38:42.0Z \u2713 bws map: 520 env.BWS_* read(s) \u2717 failed"
    assert D._sig_hit(count_only) is None


def test_a_real_bitwarden_5xx_still_reads_infra_beside_the_audit_lines():
    """Control for the other direction: a genuine Bitwarden failure is still infrastructure, and still outranks the audit finding."""
    lines = [
        "2026-11-06T10:37:30.0000000Z ##[warning]bws-secrets: attempt 4 of 4 failed (Received error message from server: [502 Bad Gateway])",
        *SECURITY_AUDIT_RUN[5:],
    ]
    assert D.classify(lines) == ("infra-likely", "bitwarden-5xx")


def test_hub_token_exchange_warning_is_no_auth_401():
    warn = (
        "DOCKERHUB_TOKEN is set without DOCKERHUB_USERNAME, so it cannot be exchanged for a Hub API token "
        "(a raw token is always HTTP 401); reading anonymously"
    )
    dependency = "dependency check failed: nginx pin is stale"
    assert D.classify([warn]) == ("unknown", "")
    assert D.classify([warn, dependency]) == D.classify([dependency])
    assert D.classify([warn, dependency])[1] != "auth-401"
    assert D.classify([warn, "request failed: HTTP 401"])[1] == "auth-401"


def test_an_expiry_the_log_reports_as_handled_is_no_operator_verdict():
    """Review 65dcaec1.2 and b74a99a2.6: `cache token is expired, refreshing` is no refused credential."""
    handled = "cache token is expired, refreshing it"
    assert (
        D.classify([handled, "dependency check failed: nginx pin is stale"])[1] != "secret-expired"
    )
    assert D.classify([handled])[0] != "operator-only"
    # Control: the refusal itself still reads operator-only.
    assert D.classify(["Error: the BWS access token has expired"]) == (
        "operator-only",
        "secret-expired",
    )


def test_a_refused_expiry_that_advises_rotation_or_was_retried_stays_operator_only():
    """Review a30dc02b.1 and .2: `rotate it` is advice and no handling word, and `retried` is a retry word."""
    assert D.classify(["Error: token has expired, rotate it"]) == (
        "operator-only",
        "secret-expired",
    )
    assert D.classify(["Error: token expired, retried 3 times"])[0] != "operator-only"
    assert D.classify(["Error: token expired, retrying in 5s"])[0] != "operator-only"
    assert D.classify(["Error: token expired, rotated automatically"])[0] != "operator-only"


def test_ordinary_application_text_about_balance_is_no_billing_refusal():
    """Review b74a99a2.5: an `insufficient balance` line with no failure word is application output."""
    assert (
        D.classify(["ledger: insufficient balance for the fixture transfer"])[0] != "operator-only"
    )
    assert D.classify(["Error: Insufficient credits to run this job"]) == (
        "operator-only",
        "billing-refused",
    )


# ---- the escape-sequences flag and the first-error-line text -----------------------


def _text_with_flag_support(monkeypatch, flags, reply):
    calls: list = []

    def fake_run(argv, **_kw):
        calls.append(argv)
        return reply

    monkeypatch.setattr(ghx, "api_escape_flags", lambda: list(flags))
    monkeypatch.setattr(D.subprocess, "run", fake_run)
    return D.GhFetcher("o/r"), calls


def test_text_passes_the_escape_flag_when_gh_has_it(monkeypatch):
    f, calls = _text_with_flag_support(monkeypatch, ["--allow-escape-sequences"], _Proc(0, "x"))
    assert f.text("actions/jobs/1/logs") == ("x", "")
    assert calls[0][-1] == "--allow-escape-sequences"


def test_text_omits_the_flag_for_an_older_gh_and_job_log_strips_escapes(monkeypatch, tmp_path):
    f, calls = _text_with_flag_support(monkeypatch, [], _Proc(0, "\x1b[31mred\x1b[0m line\n"))
    log, err = D.job_log(f, 7, completed=False, cache_dir=tmp_path)
    assert (log, err) == ("red line\n", "")
    assert "--allow-escape-sequences" not in calls[0]


def test_text_error_keeps_the_whole_first_error_line(monkeypatch):
    usage = "unknown flag: --allow-escape-sequences\n\nUsage:  gh api <endpoint> [flags]\n" + (
        "  --some-flag   print the response body\n" * 12
    )
    f, _calls = _text_with_flag_support(monkeypatch, [], _Proc(1, "", usage))
    data, err = f.text("actions/jobs/1/logs")
    assert data is None
    assert err == "unknown flag: --allow-escape-sequences"


def test_text_error_falls_back_to_stdout_when_stderr_is_only_blank_lines(monkeypatch):
    f, _calls = _text_with_flag_support(
        monkeypatch, [], _Proc(1, "HTTP 502: bad gateway\n", "\n  \n")
    )
    data, err = f.text("actions/jobs/1/logs")
    assert data is None
    assert err == "HTTP 502: bad gateway"
    # control: a real stderr line still wins over stdout
    f, _calls = _text_with_flag_support(monkeypatch, [], _Proc(1, "from stdout\n", "from stderr\n"))
    assert f.text("actions/jobs/1/logs") == (None, "from stderr")
    # control: both blank still reads as the exit code
    f, _calls = _text_with_flag_support(monkeypatch, [], _Proc(4, " \n", "\n"))
    assert f.text("actions/jobs/1/logs") == (None, "gh exited 4")


def test_first_error_line_clips_a_very_long_line_with_an_ellipsis():
    out = D._first_error_line("\n  " + "e" * 400 + "\nsecond", 1)
    assert out == "e" * 299 + "…"
    assert D._first_error_line("", 3) == "gh exited 3"


# ---- ci-trace.py --history: the CLI wiring around D.history ------------------------------


@pytest.fixture(scope="module")
def ct():
    spec = importlib.util.spec_from_file_location(
        "ci_trace_history_under_test", paths.from_root(".ci", "scripts", "ci", "ci-trace.py")
    )
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _history_cli(ct, monkeypatch, *, job_in_runs, step=17):
    """Ten runs, each jobs read costing `step` fake seconds; `job_in_runs` says whether job J ran in them."""
    ids = list(range(10, 0, -1))
    jobs = {
        "total_count": 1,
        "jobs": [{"id": 9, "name": "J" if job_in_runs else "other", "conclusion": "success"}],
    }
    routes = {"actions/workflows/ci.yml/runs": _hist_runs(ids)}
    routes.update({"actions/runs/%d/jobs" % i: jobs for i in ids})
    clock = _Clock()
    real = (
        ct.D.history
    )  # ci-trace.py loads its own copy of ci_diagnose, so that copy is the one patched
    monkeypatch.setattr(ct, "_fetcher", lambda _root: _SlowFetch(routes, clock, step))
    monkeypatch.setattr(ct.D, "history", lambda *a, **k: real(*a, clock=clock, **k))


def test_the_history_verb_says_the_budget_expired_in_text_and_json(ct, monkeypatch, capsys):
    _history_cli(ct, monkeypatch, job_in_runs=False)
    assert ct.verb_history(None, "J", False, 50) == ct.EXIT_NO_VERDICT
    text = capsys.readouterr().out
    assert "budget of 50s expired: 3 run(s) read, 7 run(s) not read" in text
    assert "--history-budget" in text
    assert "(no run among the 3 read carries job J)" in text

    assert ct.verb_history(None, "J", True, 50) == ct.EXIT_NO_VERDICT
    data = json.loads(capsys.readouterr().out)
    assert data["rows"] == []
    assert data["budget_expired"] is True
    assert (data["read"], data["unread"], data["budget_s"]) == (3, 7, 50)
    assert any("budget of 50s expired" in n for n in data["notes"])


def test_a_complete_history_scan_is_not_reported_as_expired(ct, monkeypatch, capsys):
    """Control: a fast reader finishing inside the budget prints no expiry line and the JSON says so."""
    _history_cli(ct, monkeypatch, job_in_runs=True, step=1)
    assert ct.verb_history(None, "J", False, 90) == 0
    text = capsys.readouterr().out
    assert "expired" not in text
    assert text.count("success") == 5

    assert ct.verb_history(None, "J", True, 90) == 0
    data = json.loads(capsys.readouterr().out)
    assert data["budget_expired"] is False
    assert data["unread"] == 0
    assert len(data["rows"]) == 5


def test_an_exhausted_scan_with_no_job_names_the_search_depth(ct, monkeypatch, capsys):
    _history_cli(ct, monkeypatch, job_in_runs=False, step=1)
    assert ct.verb_history(None, "J", False, 90) == ct.EXIT_NO_VERDICT
    text = capsys.readouterr().out
    assert "no completed, non-skipped run among the 10 read carries job J" in text
    assert "expired" not in text


def test_the_history_budget_flag_reaches_the_scan(ct, monkeypatch):
    seen = {}

    def stub(*args):
        seen["budget"] = args[3]
        return 0

    monkeypatch.setattr(ct, "verb_history", stub)
    assert ct.main(["--history", "J", "--history-budget", "7"]) == 0
    assert seen["budget"] == 7
