"""The one-shot stable-record backfill of `promote_r2_to_stable --backfill` (PLAN-release-notes D9, box RN7).

Nothing here reaches GitHub or R2: the run list, the logs and the Latest Release are faked on the module's own seams, and the record write is replaced by a recorder of the rows it would have merged.
"""

from __future__ import annotations

import pytest

from rediacc_ci.core import ghx
from rediacc_ci.deploy import promote_r2_to_stable as port

RUN = port.StableRun


def log_of(version: str) -> str:
    return "step output\nR2 promotion complete: edge v%s -> stable\nmore output\n" % version


LOGS = {
    101: log_of("2.9.0"),
    102: log_of("3.0.0"),
    103: "this run skipped: nothing to promote\n",
    104: log_of("3.0.1"),
    105: None,
}
RUNS = [
    RUN(104, "2026-11-20T08:00:00Z"),
    RUN(101, "2026-10-01T08:00:00Z"),
    RUN(105, "2026-09-01T08:00:00Z"),
    RUN(103, "2026-11-10T08:00:00Z"),
    RUN(102, "2026-11-01T08:00:00Z"),
]


def test_a_promote_line_names_the_version_and_the_last_one_wins() -> None:
    assert port.parse_promoted_version(log_of("3.0.1")) == "3.0.1"
    assert port.parse_promoted_version(log_of("3.0.0") + log_of("3.0.1")) == "3.0.1"


@pytest.mark.parametrize("text", ["", "no such line", "R2 promotion complete: edge v -> stable"])
def test_a_log_with_no_promote_line_names_no_version(text: str) -> None:
    assert port.parse_promoted_version(text) == ""


def test_the_rows_are_one_per_proven_version_oldest_first_and_the_rest_are_unreadable() -> None:
    rows, unreadable = port.evidence_rows(RUNS, LOGS.get)
    assert [r["version"] for r in rows] == ["2.9.0", "3.0.0", "3.0.1"]
    assert rows[-1]["promoted_at"] == "2026-11-20T08:00:00Z"
    assert sorted(unreadable) == [103, 105]


def test_a_version_two_runs_promoted_keeps_the_first_runs_time() -> None:
    runs = [RUN(1, "2026-11-01T00:00:00Z"), RUN(2, "2026-11-05T00:00:00Z")]
    rows, unreadable = port.evidence_rows(runs, lambda _id: log_of("3.0.0"))
    assert rows == [{"version": "3.0.0", "promoted_at": "2026-11-01T00:00:00Z"}]
    assert unreadable == []


def test_merging_adds_what_is_missing_keeps_what_exists_and_a_repeat_adds_nothing() -> None:
    found = [
        {"version": "2.9.0", "promoted_at": "2026-10-01T08:00:00Z"},
        {"version": "3.0.0", "promoted_at": "2026-11-01T08:00:00Z"},
    ]
    existing = [{"version": "3.0.0", "promoted_at": "2026-11-02T09:00:00Z"}]
    merged, added = port.merge_backfill(existing, found)
    assert added == 1
    assert [r["version"] for r in merged] == ["2.9.0", "3.0.0"]
    assert merged[1]["promoted_at"] == "2026-11-02T09:00:00Z", "an existing row is never replaced"
    again, none = port.merge_backfill(merged, found)
    assert none == 0
    assert again == merged


class Written:
    """A recorder standing in for `update_history`: it applies the merge to the rows it was given."""

    def __init__(self, existing: list[dict[str, str]]) -> None:
        self.existing = existing
        self.calls = 0
        self.result: list[dict[str, str]] = []

    def __call__(self, _run, merge, _stage_root) -> int:
        self.calls += 1
        self.result, added = merge(self.existing)
        return added


@pytest.fixture
def seams(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(port, "list_stable_runs", lambda _limit: list(RUNS))
    monkeypatch.setattr(port, "read_run_log", LOGS.get)
    monkeypatch.setattr(port, "latest_release_version", lambda: "3.0.1")
    monkeypatch.setenv("CLOUDFLARE_R2_ENDPOINT", "https://r2.example.test")
    monkeypatch.setenv("PROMOTE_RETRY_DELAY_S", "0")
    monkeypatch.setattr(port.awscli, "require", lambda *_a, **_k: "/usr/bin/aws")
    written = Written([])
    monkeypatch.setattr(port, "update_history", written)
    return written


def test_a_dry_run_prints_one_row_per_version_agrees_and_writes_nothing(seams, capsys) -> None:
    assert port.main(["--backfill", "--dry-run"]) == 0
    out = capsys.readouterr().out
    assert [line.split()[0] for line in out.splitlines()[:3]] == ["2.9.0", "3.0.0", "3.0.1"]
    assert "2 run(s) unreadable" in out
    assert "the Latest Release names v3.0.1; the newest backfilled row is v3.0.1: agree" in out
    assert seams.calls == 0


@pytest.mark.usefixtures("seams")
def test_a_newest_row_that_disagrees_with_the_latest_release_exits_one(monkeypatch, capsys) -> None:
    monkeypatch.setattr(port, "latest_release_version", lambda: "3.0.0")
    assert port.main(["--backfill", "--dry-run"]) == 1
    assert "DISAGREE" in capsys.readouterr().out


@pytest.mark.usefixtures("seams")
def test_an_unreadable_latest_release_is_a_disagreement_never_a_pass(monkeypatch) -> None:
    monkeypatch.setattr(port, "latest_release_version", lambda: "")
    assert port.main(["--backfill", "--dry-run"]) == 1


def test_an_unreadable_run_list_exits_two_and_writes_nothing(seams, monkeypatch) -> None:
    monkeypatch.setattr(port, "list_stable_runs", lambda _limit: None)
    assert port.main(["--backfill"]) == 2
    assert seams.calls == 0


@pytest.mark.parametrize(
    "argv", [["--backfill", "--bogus"], ["--backfill", "--limit"], ["--backfill", "--limit", "x"]]
)
def test_a_bad_argument_is_refused_before_anything_is_read(seams, argv: list[str]) -> None:
    assert port.main(argv) == 2
    assert seams.calls == 0


def test_a_real_run_writes_the_proven_rows_beside_the_existing_ones(seams, monkeypatch) -> None:
    seams.existing = [{"version": "3.0.1", "promoted_at": "2026-11-20T09:30:00Z"}]
    monkeypatch.setattr(port.r2_promote, "Transfers", lambda *_a, **_k: object())
    assert port.main(["--backfill"]) == 0
    assert seams.calls == 1
    assert [r["version"] for r in seams.result] == ["2.9.0", "3.0.0", "3.0.1"]
    assert seams.result[-1]["promoted_at"] == "2026-11-20T09:30:00Z"


def test_a_real_run_without_the_r2_endpoint_is_refused(seams, monkeypatch) -> None:
    monkeypatch.setenv("CLOUDFLARE_R2_ENDPOINT", "")
    assert port.main(["--backfill"]) == 2
    assert seams.calls == 0


def test_the_plain_promote_still_refuses_any_argument() -> None:
    assert port.main(["--bogus"]) != 0


# ---- review f824edf2: read failures, pre-write checks, a full run page -------------------------------------------


def _gh_answer(monkeypatch: pytest.MonkeyPatch, returncode: int, stdout: str, stderr: str) -> None:
    monkeypatch.setattr(
        port.gh_retry,
        "gh",
        lambda args, **_k: ghx.GhResult(["gh", *args], returncode, stdout, stderr),
    )


def test_a_log_github_no_longer_holds_reads_as_gone(monkeypatch) -> None:
    _gh_answer(monkeypatch, 1, "", "failed to get run log: log not found")
    assert port.read_run_log(7) is None


@pytest.mark.parametrize(
    "stderr",
    [
        "HTTP 404: Not Found",
        "HTTP 410: Gone",
        "the logs have expired",
        "log is no longer available",
    ],
)
def test_every_gone_marker_reads_as_gone(monkeypatch, stderr: str) -> None:
    """6961a36b.3: each marker, not only `log not found`, so a typo in one fails here."""
    _gh_answer(monkeypatch, 1, "", stderr)
    assert port.read_run_log(7) is None


@pytest.mark.parametrize(
    "stderr", ["API rate limit exceeded for user", "HTTP 502: Bad Gateway", "Bad credentials"]
)
def test_any_other_log_read_failure_raises_never_reads_as_gone(monkeypatch, stderr: str) -> None:
    """f824edf2.1: a transient failure once read as 'unreadable' and dropped a readable run's version."""
    _gh_answer(monkeypatch, 1, "", stderr)
    with pytest.raises(port.LogReadError):
        port.read_run_log(7)


def test_a_log_read_failure_mid_loop_exits_two_and_writes_nothing(seams, monkeypatch) -> None:
    def flaky(run_id: int) -> str | None:
        if run_id == 102:
            raise port.LogReadError("run 102: rate limited")
        return LOGS.get(run_id)

    monkeypatch.setattr(port, "read_run_log", flaky)
    monkeypatch.setattr(port.r2_promote, "Transfers", lambda *_a, **_k: object())
    assert port.main(["--backfill"]) == 2
    assert seams.calls == 0


def test_a_real_run_with_no_aws_cli_is_refused_before_anything_is_read(seams, monkeypatch) -> None:
    """f824edf2.2: --backfill returned before main's awscli.require()."""
    read: list[int] = []

    def listed(_limit):
        read.append(1)
        return list(RUNS)

    monkeypatch.setattr(port, "list_stable_runs", listed)

    def missing(*_a, **_k):
        raise port.common.RefusalError("no aws CLI")

    monkeypatch.setattr(port.awscli, "require", missing)
    assert port.main(["--backfill"]) == 1
    assert seams.calls == 0
    assert read == []


@pytest.mark.usefixtures("seams")
def test_a_dry_run_needs_no_aws_cli(monkeypatch) -> None:
    def missing(*_a, **_k):
        raise port.common.RefusalError("no aws CLI")

    monkeypatch.setattr(port.awscli, "require", missing)
    assert port.main(["--backfill", "--dry-run"]) == 0


def test_a_non_numeric_retry_delay_is_a_structured_refusal(seams, monkeypatch, capsys) -> None:
    """f824edf2.4: float() raised an uncaught ValueError traceback."""
    monkeypatch.setenv("PROMOTE_RETRY_DELAY_S", "ten")
    assert port.main(["--backfill"]) == 2
    assert "PROMOTE_RETRY_DELAY_S must be a number" in capsys.readouterr().err
    assert seams.calls == 0


@pytest.mark.parametrize("delay", ["nan", "inf", "-5"])
def test_a_non_finite_or_negative_retry_delay_is_refused(seams, monkeypatch, capsys, delay) -> None:
    """6961a36b.2: float() accepts these, the writer must not."""
    monkeypatch.setenv("PROMOTE_RETRY_DELAY_S", delay)
    assert port.main(["--backfill"]) == 2
    assert "PROMOTE_RETRY_DELAY_S must be a number" in capsys.readouterr().err
    assert seams.calls == 0


@pytest.mark.usefixtures("seams")
@pytest.mark.parametrize("delay", ["0", "2.5"])
def test_a_finite_non_negative_retry_delay_is_admitted(monkeypatch, delay) -> None:
    monkeypatch.setenv("PROMOTE_RETRY_DELAY_S", delay)
    writer = port._backfill_writer()
    assert isinstance(writer, tuple)
    assert writer[1] == float(delay)


@pytest.mark.usefixtures("seams")
def test_a_full_run_page_warns_that_older_runs_may_be_missing(capsys) -> None:
    """f824edf2.5: the --limit cap dropped older promotes without a word."""
    assert port.main(["--backfill", "--dry-run", "--limit", str(len(RUNS))]) == 0
    assert "the run list is full at --limit %d" % len(RUNS) in capsys.readouterr().err
    assert port.main(["--backfill", "--dry-run", "--limit", str(len(RUNS) + 1)]) == 0
    assert "the run list is full" not in capsys.readouterr().err
