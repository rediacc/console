"""Control for the root conftest's `no_real_bws_store` guard: a test that reaches the real store without opting in is refused with the guard's message, and one that pins its seams under tmp_path is not."""

from __future__ import annotations

import subprocess
import sys

import pytest

from rediacc_ci.core import bws_env

GUARD = "no_real_bws_store"


def test_listing_on_a_real_binary_is_refused() -> None:
    with pytest.raises(bws_env.RefusalError) as caught:
        bws_env.listing("/usr/bin/bws")
    assert GUARD in str(caught.value)


def test_the_default_token_file_is_refused(monkeypatch) -> None:
    monkeypatch.delenv(bws_env.ACCESS_ENV, raising=False)
    monkeypatch.delenv(bws_env.BOOTSTRAP_FILE_ENV, raising=False)
    monkeypatch.delenv("XDG_CONFIG_HOME", raising=False)
    with pytest.raises(bws_env.RefusalError) as caught:
        bws_env.read_token({})
    assert GUARD in str(caught.value)


def test_the_writer_outside_the_scratch_base_is_refused() -> None:
    with pytest.raises(bws_env.RefusalError) as caught:
        bws_env.write_secret("/home", {"op": "edit"}, {})
    assert GUARD in str(caught.value)


def test_the_profile_token_default_file_is_refused() -> None:
    """Review f64e53a1.2: `read_profile_token` is guarded too; an env naming no scratch file points at the operator's real directory."""
    with pytest.raises(bws_env.RefusalError) as caught:
        bws_env.read_profile_token("some-profile-token.json", {})
    assert GUARD in str(caught.value)


@pytest.mark.parametrize("empty", ["", None])
def test_an_empty_path_is_refused_even_when_the_cwd_is_scratch(
    tmp_path, monkeypatch, empty
) -> None:
    """Review f64e53a1.1: an empty path resolves to the cwd, so a test that chdir'd under the temp base must not turn it into an allowed scratch path."""
    monkeypatch.chdir(tmp_path)
    with pytest.raises(bws_env.RefusalError) as caught:
        bws_env.listing(empty)
    assert GUARD in str(caught.value)
    with pytest.raises(bws_env.RefusalError):
        bws_env.write_secret(empty, {"op": "edit"}, {})


def test_hydrate_without_a_stub_never_reaches_the_store(monkeypatch) -> None:
    """The incident's shape: the real profile table, no token in the environment. The run ends in a refusal and the environment gains no value."""
    monkeypatch.delenv(bws_env.ACCESS_ENV, raising=False)
    with pytest.raises(bws_env.RefusalError):
        bws_env.hydrate(["CLOUDFLARE_API_TOKEN"], env={})


def test_a_token_file_under_tmp_path_is_read(tmp_path) -> None:
    token = tmp_path / "t"
    token.write_text("x\n", encoding="utf-8")
    token.chmod(0o600)
    tmp_path.chmod(0o700)
    assert bws_env.read_token({bws_env.BOOTSTRAP_FILE_ENV: str(token)}) == "x"


@pytest.mark.real_bws_store
def test_the_marker_stands_the_guard_down() -> None:
    assert bws_env.listing.__module__ == bws_env.__name__
    # The marker opens Bitwarden; OpenBao stays a closed port, for a child process too.
    said = "import os; print(os.environ['BAO_ADDR'])"
    child = subprocess.run(
        [sys.executable, "-c", said], capture_output=True, text=True, check=False
    )
    assert child.stdout.strip() == "http://127.0.0.1:9", child.stderr
