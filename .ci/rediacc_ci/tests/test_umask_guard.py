"""`umask_guard.umask_kept`: a leaked umask fails the test that leaked it and never reaches the next one."""

from __future__ import annotations

import os

import pytest

from rediacc_ci.tests import umask_guard


def _umask() -> int:
    value = os.umask(0o022)
    os.umask(value)
    return value


def test_a_leaked_umask_fails_and_is_put_back() -> None:
    before = _umask()
    with (
        pytest.raises(pytest.fail.Exception, match="left the process umask at 000"),
        umask_guard.umask_kept(),
    ):
        os.umask(0)
    assert _umask() == before


def test_a_restored_umask_passes() -> None:
    with umask_guard.umask_kept():
        os.umask(os.umask(0))


def test_the_block_s_own_error_is_kept_and_the_umask_is_put_back() -> None:
    before = _umask()

    def body() -> None:
        with umask_guard.umask_kept():
            os.umask(0)
            raise ValueError("own error")

    with pytest.raises(ValueError, match="own error"):
        body()
    assert _umask() == before


def test_the_suite_s_conftest_wraps_every_test_in_the_guard(request: pytest.FixtureRequest) -> None:
    assert "_umask_does_not_leak" in request.fixturenames
