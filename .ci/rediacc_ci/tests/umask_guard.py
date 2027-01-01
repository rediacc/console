"""Catches a test that leaves the process umask changed.

The umask is process-wide, so a leaked one changes the file modes of every later test in the same xdist worker. On 2026-12-23 one `os.umask(0)` in test_dev_bao_rotate turned recorded 0644 files into 0666 in test_version_bump, test_build_build_renet and test_build_pkg_repo, and made a scratch root group-writable for a gate test, and none of those failures named the cause.

The conftest beside this file wraps every test in `umask_kept`, so the test that leaks is the one that fails.
"""

from __future__ import annotations

import contextlib
import os
from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    from collections.abc import Iterator


@contextlib.contextmanager
def umask_kept() -> Iterator[None]:
    """Put the umask back when the block ends, and fail when the block had changed it."""
    before = os.umask(0o022)
    os.umask(before)
    try:
        yield
    finally:
        after = os.umask(before)
    if after != before:
        pytest.fail(
            "this test left the process umask at %03o (it was %03o); restore it in a `finally`"
            % (after, before)
        )
