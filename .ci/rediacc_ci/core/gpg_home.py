"""Ends the gpg-agent of a throwaway GNUPGHOME.

gpg starts one agent for each home, and it outlives both the call and the deleted directory. It can hold the unlocked signing key in memory, so every tool that signs or exports in a home of its own calls this before it removes that home (an agent mostly ends by itself when its home is gone, but one of a test run was found six hours later on 2026-12-27).
"""

from __future__ import annotations

import contextlib
import os
import subprocess
import tempfile
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Iterator


def kill_agent(home: str | os.PathLike[str]) -> None:
    """Never raises: a hung or missing gpgconf must not hide the result of the tool."""
    with contextlib.suppress(OSError, subprocess.TimeoutExpired):
        subprocess.run(
            ["gpgconf", "--homedir", os.fspath(home), "--kill", "gpg-agent"],
            capture_output=True,
            check=False,
            timeout=30,
        )


@contextlib.contextmanager
def throwaway_home() -> Iterator[str]:
    """A private GNUPGHOME that is gone afterwards, its agent with it."""
    with tempfile.TemporaryDirectory(prefix="gnupg-") as home:
        try:
            yield home
        finally:
            kill_agent(home)
