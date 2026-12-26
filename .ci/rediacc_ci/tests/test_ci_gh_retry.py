"""`gh_retry`: a transient GitHub failure is retried with backoff, anything else fails at once. Fake runner, fake sleep, no network."""

from __future__ import annotations

import pytest

from rediacc_ci.ci import budget_report as br
from rediacc_ci.core import gh_retry, ghx

SERVER_ERROR = "gh: Server Error (HTTP 502)"
NOT_FOUND = "gh: Not Found (HTTP 404)"


class _Runner:
    def __init__(self, *outcomes):
        self.outcomes = list(outcomes)
        self.calls = []

    def __call__(self, args, **kw):
        self.calls.append((args, kw))
        rc, out, err = self.outcomes[min(len(self.calls), len(self.outcomes)) - 1]
        return ghx.GhResult(["gh", *args], rc, out, err)


def _run(runner):
    slept: list[float] = []
    result = gh_retry.api_json("repos/o/r/x", runner=runner, sleep=slept.append)
    return result, slept


def test_a_502_then_success_passes_with_one_backoff():
    runner = _Runner((1, "", SERVER_ERROR), (0, '{"jobs": []}', ""))
    result, slept = _run(runner)
    assert result == {"jobs": []}
    assert len(runner.calls) == 2
    assert slept == [gh_retry.DELAY_S]
    assert all(kw == {"env": None, "attempts": 1} for _a, kw in runner.calls)


def test_a_local_timeout_is_retried_like_a_502():
    """A call killed by its own timeout prints nothing; it is transient all the same."""

    class _TimesOutOnce(_Runner):
        def __call__(self, args, **kw):
            self.calls.append((args, kw))
            if len(self.calls) == 1:
                return ghx.GhResult(["gh", *args], 124, "", "", timed_out=True)
            return ghx.GhResult(["gh", *args], 0, '{"jobs": []}', "")

    runner = _TimesOutOnce()
    result, slept = _run(runner)
    assert result == {"jobs": []}
    assert len(runner.calls) == 2
    assert slept == [gh_retry.DELAY_S]
    assert gh_retry.is_transient(gh_retry.TIMED_OUT_TEXT)
    # CONTROL: a plain failure with no stderr is still not retried.
    silent = _Runner((1, "", ""))
    with pytest.raises(ghx.GhError):
        _run(silent)
    assert len(silent.calls) == 1


def test_env_reaches_gh_unchanged_on_every_attempt():
    """review_budget passes a token through `env`; each retried call must carry it."""
    runner = _Runner((1, "", SERVER_ERROR), (0, "{}", ""))
    env = {"GH_TOKEN": "t"}
    gh_retry.gh(["api", "x"], env=env, runner=runner, sleep=lambda _s: None)
    assert [kw["env"] for _a, kw in runner.calls] == [env, env]


def test_three_502s_fail_naming_the_error():
    runner = _Runner((1, "", SERVER_ERROR))
    slept: list[float] = []
    with pytest.raises(ghx.GhError, match="Server Error"):
        gh_retry.api_json("repos/o/r/x", runner=runner, sleep=slept.append)
    assert len(runner.calls) == gh_retry.ATTEMPTS == 3
    assert slept == [5.0, 15.0]


def test_a_404_fails_at_once_without_retry():
    runner = _Runner((1, "", NOT_FOUND))
    slept: list[float] = []
    with pytest.raises(ghx.GhError, match="Not Found"):
        gh_retry.api_json("repos/o/r/x", runner=runner, sleep=slept.append)
    assert len(runner.calls) == 1
    assert slept == []


@pytest.mark.parametrize(
    "text",
    [
        "read tcp 10.0.0.1:1->140.82.0.1:443: read: connection reset by peer",
        "stream error: stream ID 1; CANCEL; received from peer",
        "error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com",
        "gh: Bad Gateway (HTTP 502)",
        "gh: Service Unavailable (HTTP 503)",
    ],
)
def test_connection_resets_and_other_5xx_are_transient(text):
    assert gh_retry.is_transient(text)


@pytest.mark.parametrize(
    "text",
    [
        "gh: Not Found (HTTP 404)",
        "gh: Forbidden (HTTP 403)",
        "HTTP 401: Bad credentials",
        "gh: API rate limit exceeded",
        "",
    ],
)
def test_client_errors_and_rate_limits_are_not_transient(text):
    assert not gh_retry.is_transient(text)


def test_budget_report_reads_ride_the_retry(monkeypatch):
    """fetch_jobs hits a 502 once and still returns the jobs; the plain `ghx.gh` path is never used for it."""
    runner = _Runner((1, "", SERVER_ERROR), (0, '{"jobs": [{"id": 1}], "total_count": 1}', ""))
    monkeypatch.setattr(ghx, "gh", runner)
    monkeypatch.setattr(gh_retry.time, "sleep", lambda _s: None)
    assert br.fetch_jobs("o/r", 9) == [{"id": 1}]
    assert len(runner.calls) == 2


def test_artifact_download_does_not_retry_a_404(monkeypatch):
    n: list[int] = []

    class P:
        returncode, stdout, stderr = 1, b"", NOT_FOUND.encode()

    def run(*_a, **_k):
        n.append(1)
        return P()

    monkeypatch.setattr(br.subprocess, "run", run)
    monkeypatch.setattr(br.time, "sleep", lambda _s: None)
    with pytest.raises(ghx.GhBadOutputError):
        br.download_artifact_zip("o/r", 7)
    assert len(n) == 1


def test_repo_and_timeout_reach_gh_on_every_attempt_only_when_set():
    """PLAN-gh-retry G0: a call site resolving `{owner}/{repo}` names the repo, and an artifact download needs more than ghx's 30 s; unset, neither is passed, so an older runner still fits."""
    runner = _Runner((1, "", SERVER_ERROR), (0, "{}", ""))
    gh_retry.gh(["api", "x"], repo="o/r", timeout=120, runner=runner, sleep=lambda _s: None)
    assert [(kw["repo"], kw["timeout"]) for _a, kw in runner.calls] == [("o/r", 120), ("o/r", 120)]
    bare = _Runner((0, "{}", ""))
    gh_retry.gh(["api", "x"], runner=bare, sleep=lambda _s: None)
    assert bare.calls[0][1] == {"env": None, "attempts": 1}


# -- the shell-facing verb: `python3 -m rediacc_ci.core.gh_retry <what> -- <gh args>` ----------


def _verb(runner, *argv, capsys):
    slept: list[float] = []
    rc = gh_retry.main(list(argv), runner=runner, sleep=slept.append)
    captured = capsys.readouterr()
    return rc, captured.out, captured.err, slept


def test_verb_success_passes_stdout_through_without_trailing_newlines(capsys):
    runner = _Runner((0, "3\n\n", ""))
    rc, out, err, slept = _verb(
        runner, "rollback-label search", "--", "pr", "list", "--jq", "length", capsys=capsys
    )
    assert (rc, out, err, slept) == (0, "3\n", "", [])
    assert runner.calls[0][0] == ["pr", "list", "--jq", "length"]


def test_verb_404_prints_release_not_found_without_retry(capsys):
    stderr = "release not found"
    runner = _Runner((1, "", stderr))
    rc, out, err, slept = _verb(
        runner, "release lookup", "--", "release", "view", "v0.0.0-nope", capsys=capsys
    )
    assert rc == 1
    assert out == ""
    assert len(runner.calls) == 1
    assert slept == []
    assert "release lookup: gh failed after 1 attempt (last exit 1)." in err
    assert "    release not found" in err.splitlines()


def test_verb_5xx_retries_twice_with_injected_sleep_then_fails(capsys):
    runner = _Runner((1, "", SERVER_ERROR))
    rc, _out, err, slept = _verb(runner, "pr search", "--", "pr", "list", capsys=capsys)
    assert rc == 1
    assert len(runner.calls) == 3
    assert slept == [5.0, 15.0]
    assert err.count("transient failure") == 2
    assert "pr search: gh failed after 3 attempts (last exit 1)." in err
    assert "    %s" % SERVER_ERROR in err.splitlines()


def test_verb_5xx_then_success_returns_the_output(capsys):
    runner = _Runner((1, "", SERVER_ERROR), (0, "7\n", ""))
    rc, out, err, slept = _verb(runner, "pr search", "--", "pr", "list", capsys=capsys)
    assert (rc, out, slept) == (0, "7\n", [5.0])
    assert err.count("retrying") == 1


def test_verb_without_the_separator_is_a_usage_error(capsys):
    rc, _out, err, _slept = _verb(_Runner((0, "", "")), "what", "pr", "list", capsys=capsys)
    assert rc == 2
    assert "usage:" in err
