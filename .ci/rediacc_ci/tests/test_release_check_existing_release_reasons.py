"""Every refusal of `check_existing_release` and its `local_gates` caller names its cause (finding #60d1e3f: "refused v4.0.2: exit 1 with no output")."""

from __future__ import annotations

import base64
import functools
import json
import subprocess
import time
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci.core import gh_retry
from rediacc_ci.release import check_existing_release, local_gates, mldsa65, sign_manifest

if TYPE_CHECKING:
    import pathlib


def _done(rc: int, out: str = "", err: str = "") -> subprocess.CompletedProcess[str]:
    return subprocess.CompletedProcess([], rc, out, err)


def _fake_run(
    monkeypatch: pytest.MonkeyPatch, answers: list[subprocess.CompletedProcess[str]]
) -> list[list[str]]:
    calls: list[list[str]] = []

    def run(cmd: list[str], **_kw: Any) -> subprocess.CompletedProcess[str]:
        calls.append(list(cmd))
        return answers.pop(0)

    monkeypatch.setattr(check_existing_release.subprocess, "run", run)
    monkeypatch.setenv("VERSION", "4.0.2")
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    return calls


# --------------------------------------------------------------------------- the R2 manifest read (operator ruling ASKED:2026-12-19T10:54Z: the R2 release manifest is the version source, GitHub Releases are retired)


def _curl_answer(status: int | str, body: str = "") -> subprocess.CompletedProcess[str]:
    """What `curl -sS -w '\\n%{http_code}'` prints for an HTTP answer."""
    return _done(0, "%s\n%s" % (body, status))


def _manifest(version: str) -> str:
    """A manifest signed with the pinned test key."""
    return _signed(version)


def _forged(version: str) -> str:
    """An unsigned manifest, what anyone able to answer the request could serve."""
    return '{"version": "%s", "releaseDate": "2026-12-19"}' % version


# --------------------------------------------------------------------------- signed and forged manifests (the probe trusts a pass only from a verified manifest)

_SEED = bytes(range(32))


@pytest.fixture(autouse=True)
def _pinned_test_key(monkeypatch: pytest.MonkeyPatch) -> None:
    public = mldsa65.public_key(_SEED)
    keys = {mldsa65.key_id(public): base64.b64encode(public).decode("ascii")}
    monkeypatch.setattr(sign_manifest, "PINNED_KEYS", keys)


@functools.cache
def _signed(version: str) -> str:
    public = mldsa65.public_key(_SEED)
    keys = {mldsa65.key_id(public): base64.b64encode(public).decode("ascii")}
    data = {"version": version, "releaseDate": "2026-12-19"}
    return json.dumps(sign_manifest.sign_data(data, _SEED, keys=keys))


def _fake_world(
    monkeypatch: pytest.MonkeyPatch,
    manifests: dict[str, subprocess.CompletedProcess[str]],
    *,
    tags: str = "",
) -> list[list[str]]:
    """git answers from the fixture, curl answers per channel from `manifests`; ANY OTHER BINARY (above all `gh`) fails the test. Nothing touches a network or sleeps."""
    calls: list[list[str]] = []

    def run(cmd: list[str], **_kw: Any) -> subprocess.CompletedProcess[str]:
        calls.append(list(cmd))
        if cmd[:2] == ["git", "fetch"]:
            return _done(0)
        if cmd[:2] == ["git", "tag"]:
            return _done(0, out=tags)
        if cmd[0] == "curl":
            url = cmd[-1]
            for channel, answer in manifests.items():
                if url.endswith("/cli/%s/manifest.json" % channel):
                    return answer
            raise AssertionError("curl asked for a URL the fixture does not know: %s" % url)
        raise AssertionError("the version check ran %r" % cmd)

    def no_gh(*_a: Any, **_k: Any) -> Any:
        raise AssertionError("the version check called gh_retry.gh: GitHub Releases are retired")

    monkeypatch.setattr(check_existing_release.subprocess, "run", run)
    monkeypatch.setattr(gh_retry, "gh", no_gh)
    monkeypatch.setattr(time, "sleep", lambda _s: None)
    monkeypatch.setenv("VERSION", "4.0.2")
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    return calls


def test_the_version_check_never_calls_gh(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """RED-FIRST: before the change the check asks `gh release view`."""
    calls = _fake_world(
        monkeypatch,
        {
            "edge": _curl_answer(200, _manifest("4.0.1")),
            "stable": _curl_answer(200, _manifest("4.0.0")),
        },
    )
    assert check_existing_release.main([]) == 0
    assert capsys.readouterr().out == "Version v4.0.2 is available for publishing.\n"
    assert "gh" not in {call[0] for call in calls}
    assert not hasattr(check_existing_release, "gh_retry")


def test_an_unreadable_manifest_refuses_and_names_its_cause(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """RED-FIRST: before the change a manifest nobody read could not refuse anything, and a gh failure that was neither not-found nor transient read as available (worklist #38b045ed)."""
    _fake_world(
        monkeypatch,
        {
            "edge": _done(7, err="curl: (7) Failed to connect to releases.example"),
            "stable": _curl_answer(404),
        },
    )
    # `_fake_world`'s gh tripwire stays installed: any gh call fails this test.
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "cli/edge/manifest.json" in out
    assert "Failed to connect" in out
    assert "available" not in out


def test_a_silent_quiet_fetch_failure_is_retried_loudly_and_named(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    calls = _fake_run(
        monkeypatch,
        [_done(1), _done(1, err="! [rejected] v4.0.1 -> v4.0.1 (would clobber existing tag)")],
    )
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "would clobber existing tag" in out
    assert "exit 1" in out
    assert calls[1] == ["git", "fetch", "--tags"]


def test_a_quiet_failure_that_passes_on_the_loud_retry_goes_on_to_the_checks(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(1), _done(0), _done(0, out="v4.0.2\n")])
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "fetch --tags failed" not in out
    assert "Git tag v4.0.2 already exists" in out


def test_a_successful_fetch_passes_its_stderr_to_the_log(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(0, err="From origin: new tag"), _done(0, out="v4.0.2\n")])
    assert check_existing_release.main([]) == 1
    assert "From origin: new tag" in capsys.readouterr().err


def test_a_fetch_failure_with_stderr_prints_it(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(128, err="fatal: no remote")])
    assert check_existing_release.main([]) == 128
    assert "fatal: no remote" in capsys.readouterr().out


def test_a_fetch_failure_that_stays_silent_says_so(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(1), _done(1)])
    assert check_existing_release.main([]) == 1
    assert "git printed nothing" in capsys.readouterr().out


def test_a_failing_tag_list_names_its_cause(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(0), _done(2, err="fatal: not a git repository")])
    assert check_existing_release.main([]) == 2
    assert "not a git repository" in capsys.readouterr().out


def test_an_existing_tag_names_the_tag(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(0), _done(0, out="v4.0.2\n")])
    assert check_existing_release.main([]) == 1
    assert "Git tag v4.0.2 already exists" in capsys.readouterr().out


def test_control_a_free_version_prints_only_the_available_line(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(
        monkeypatch,
        {
            "edge": _curl_answer(200, _manifest("4.0.1")),
            "stable": _curl_answer(200, _manifest("4.0.0")),
        },
    )
    assert check_existing_release.main([]) == 0
    assert capsys.readouterr().out == "Version v4.0.2 is available for publishing.\n"


def test_github_repository_is_not_needed_any_more(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(
        monkeypatch,
        {
            "edge": _curl_answer(200, _manifest("4.0.1")),
            "stable": _curl_answer(200, _manifest("4.0.1")),
        },
    )
    monkeypatch.delenv("GITHUB_REPOSITORY")
    assert check_existing_release.main([]) == 0
    assert "is available for publishing" in capsys.readouterr().out


def test_a_tag_refuses_before_any_manifest_is_read(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    calls = _fake_world(monkeypatch, {}, tags="v4.0.2\n")
    assert check_existing_release.main([]) == 1
    assert "Git tag v4.0.2 already exists" in capsys.readouterr().out
    assert [c[0] for c in calls] == ["git", "git"]


def test_a_404_cannot_be_told_from_a_forged_404_and_refuses(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """RED-FIRST: before the change a 404 on a channel was read as "nothing published" and let a published version through."""
    for missing in ("edge", "stable"):
        answers = {
            "edge": _curl_answer(200, _manifest("4.0.1")),
            "stable": _curl_answer(200, _manifest("4.0.1")),
        }
        answers[missing] = _curl_answer(404)
        _fake_world(monkeypatch, answers)
        assert check_existing_release.main([]) == 1, missing
        out = capsys.readouterr().out
        assert "cli/%s/manifest.json does not exist (HTTP 404)" % missing in out
        assert "available" not in out


def test_a_forged_lower_version_manifest_refuses_naming_the_cause(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """RED-FIRST: an unsigned manifest naming a LOWER version hid an already-published version from the probe."""
    for forged in ("edge", "stable"):
        answers = {
            "edge": _curl_answer(200, _manifest("4.0.1")),
            "stable": _curl_answer(200, _manifest("4.0.1")),
        }
        answers[forged] = _curl_answer(200, _forged("3.0.0"))
        _fake_world(monkeypatch, answers)
        assert check_existing_release.main([]) == 1, forged
        out = capsys.readouterr().out
        assert "cli/%s/manifest.json names v3.0.0" % forged in out
        assert "unsigned" in out
        assert "available" not in out


def test_a_manifest_with_a_bad_signature_refuses_like_an_unsigned_one(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    tampered = json.loads(_manifest("4.0.1"))
    tampered["version"] = "3.0.0"
    _fake_world(
        monkeypatch,
        {
            "edge": _curl_answer(200, json.dumps(tampered)),
            "stable": _curl_answer(200, _manifest("4.0.1")),
        },
    )
    assert check_existing_release.main([]) == 1
    assert "not trusted" in capsys.readouterr().out


def test_a_stable_manifest_naming_the_version_refuses(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(
        monkeypatch,
        {
            "edge": _curl_answer(200, _manifest("4.0.2")),
            "stable": _curl_answer(200, _manifest("4.0.2")),
        },
    )
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "::error::Release v4.0.2 already exists (cli/stable/manifest.json names it)" in out
    assert "Aborting to prevent duplicate publish." in out


def test_a_stable_manifest_above_the_version_refuses(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(
        monkeypatch,
        {
            "edge": _curl_answer(200, _manifest("4.0.1")),
            "stable": _curl_answer(200, _manifest("4.1.0")),
        },
    )
    assert check_existing_release.main([]) == 1
    assert "cli/stable/manifest.json names v4.1.0, newer than v4.0.2" in capsys.readouterr().out


def test_an_edge_manifest_above_the_version_refuses(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(
        monkeypatch,
        {
            "edge": _curl_answer(200, _manifest("4.0.10")),
            "stable": _curl_answer(200, _manifest("4.0.1")),
        },
    )
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "cli/edge/manifest.json names v4.0.10, newer than v4.0.2" in out
    assert "move the edge pointer backwards" in out


def test_control_an_edge_manifest_naming_the_version_is_not_a_refusal(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The stage upload writes `cli/edge/manifest.json` BEFORE the seal, and `release.local`'s `lock-check-seal` runs this check right after it: the run's own manifest must not refuse the run. The sentinel and the tag decide whether the version is sealed."""
    _fake_world(
        monkeypatch,
        {
            "edge": _curl_answer(200, _manifest("4.0.2")),
            "stable": _curl_answer(200, _manifest("4.0.1")),
        },
    )
    assert check_existing_release.main([]) == 0
    assert "is available for publishing" in capsys.readouterr().out


def test_versions_compare_as_numbers_not_text(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """4.0.9 is below 4.0.10; a text compare would call it above."""
    _fake_world(
        monkeypatch,
        {
            "edge": _curl_answer(200, _manifest("4.0.9")),
            "stable": _curl_answer(200, _manifest("4.0.1")),
        },
    )
    monkeypatch.setenv("VERSION", "4.0.10")
    assert check_existing_release.main([]) == 0
    assert "Version v4.0.10 is available" in capsys.readouterr().out


def test_every_unreadable_manifest_is_named_not_only_the_first(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(
        monkeypatch,
        {"edge": _curl_answer(403), "stable": _done(28, err="curl: (28) Operation timed out")},
    )
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "cli/edge/manifest.json" in out
    assert "HTTP 403" in out
    assert "cli/stable/manifest.json" in out
    assert "Operation timed out" in out
    assert "available" not in out


def test_a_manifest_that_is_not_json_refuses_naming_it(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(
        monkeypatch,
        {"edge": _curl_answer(200, "<html>captive portal</html>"), "stable": _curl_answer(404)},
    )
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "cli/edge/manifest.json is not JSON" in out
    assert "available" not in out


def test_a_manifest_with_no_usable_version_refuses_naming_it(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    for body in (
        '{"releaseDate": "2026-12-19"}',
        '{"version": "latest"}',
        '{"version": null}',
        "[]",
    ):
        _fake_world(monkeypatch, {"edge": _curl_answer(200, body), "stable": _curl_answer(404)})
        assert check_existing_release.main([]) == 1, body
        out = capsys.readouterr().out
        assert "cli/edge/manifest.json names no X.Y.Z version" in out, body
        assert "available" not in out, body


def test_a_missing_curl_refuses_naming_it(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(monkeypatch, {"edge": _curl_answer(404), "stable": _curl_answer(404)})
    real = check_existing_release.subprocess.run

    def run(cmd: list[str], **kw: Any) -> subprocess.CompletedProcess[str]:
        if cmd[0] == "curl":
            raise FileNotFoundError("curl")
        return real(cmd, **kw)

    monkeypatch.setattr(check_existing_release.subprocess, "run", run)
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "curl is not installed" in out
    assert "available" not in out


def test_a_hung_curl_refuses_naming_the_wait(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(monkeypatch, {"edge": _curl_answer(404), "stable": _curl_answer(404)})
    real = check_existing_release.subprocess.run

    def run(cmd: list[str], **kw: Any) -> subprocess.CompletedProcess[str]:
        if cmd[0] == "curl":
            raise subprocess.TimeoutExpired(cmd, kw.get("timeout", 0))
        return real(cmd, **kw)

    monkeypatch.setattr(check_existing_release.subprocess, "run", run)
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "no answer from" in out
    assert "available" not in out


def test_a_version_that_is_not_x_y_z_cannot_be_placed_and_refuses(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_world(monkeypatch, {"edge": _curl_answer(404), "stable": _curl_answer(404)})
    for bad in ("4.0", "v4.0.2"):
        monkeypatch.setenv("VERSION", bad)
        assert check_existing_release.main([]) == 1, bad
        assert "is not X.Y.Z" in capsys.readouterr().out


def test_live_existing_names_an_unstartable_check(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")

    def boom(*_a: Any, **_k: Any) -> None:
        raise FileNotFoundError("no such interpreter")

    monkeypatch.setattr(local_gates.subprocess, "run", boom)
    free, said = local_gates.live_existing(tmp_path, "4.0.2")
    assert not free
    assert "could not be started" in said
    assert "no such interpreter" in said


def test_live_existing_an_empty_answer_says_nothing_was_printed(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    monkeypatch.setattr(local_gates.subprocess, "run", lambda *_a, **_k: _done(1))
    free, said = local_gates.live_existing(tmp_path, "4.0.2")
    assert not free
    assert "exit 1" in said
    assert "printed nothing" in said


def test_live_existing_passes_the_reason_through(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    monkeypatch.setattr(
        local_gates.subprocess,
        "run",
        lambda *_a, **_k: _done(1, "::error::Git tag v4.0.2 already exists.\n"),
    )
    assert local_gates.live_existing(tmp_path, "4.0.2") == (
        False,
        "::error::Git tag v4.0.2 already exists.",
    )


def test_live_existing_control_free_prints_its_line(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    monkeypatch.setattr(
        local_gates.subprocess,
        "run",
        lambda *_a, **_k: _done(0, "Version v4.0.2 is available for publishing.\n"),
    )
    assert local_gates.live_existing(tmp_path, "4.0.2")[0] is True
