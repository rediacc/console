"""Name each red test while the suite is still running.

WHY (operator order of 2026-12-24). `check_pytest` captures pytest's output and prints it when the suite ends, so in ci:quick runs 32, 35 and 36 a test that was red in the first minutes was shown after 40 to 42. The suite goes on, since every other result is useful; only the name comes early.

TWO HALVES, ONE FILE BETWEEN THEM. Inside pytest, the plugin (`-p rediacc_ci.pytest_red_names --red-names <path>`, `red_args`) appends each red test's node id to `<path>` as its report arrives. Under xdist that is the controller, which receives every worker's report the moment the worker sends it; a worker itself writes nothing. In the gate, `announce(<path>)` watches the file from a thread while the suite runs and prints one `pytest-red:` line per test, at most CAP of them, and the count beyond at the end.

A caller that holds the gate's output until it exits, as `scripts/ci-runner/exec.ts` does, shows the lines late; the names file is current either way.

The lines are news, never the verdict: `check_pytest` judges the exit code and the junit as before. A file that failed to import is named too, by its path.

This module is imported by the gate, whose interpreter has no pytest, so it imports pytest for types only.
"""

from __future__ import annotations

import contextlib
import pathlib
import threading
import typing

from rediacc_ci.quality import pytest_slow_ratchet

if typing.TYPE_CHECKING:
    from collections.abc import Callable, Iterator

    import pytest

OPTION = "--red-names"
CAP = 50
POLL_S = 0.5


def red_names_path(junit: pathlib.Path) -> pathlib.Path:
    """The names file of the run whose junit is `junit`: `<stem>.red.txt` beside it."""
    return junit.with_suffix(".red.txt")


def red_args(junit: pathlib.Path) -> list[str]:
    """The pytest arguments that load this plugin and point it at `junit`'s names file."""
    return ["-p", __name__, OPTION, str(red_names_path(junit))]


# --------------------------------------------------------------------------- inside pytest


class RedNames:
    """The plugin object `pytest_configure` registers in the one process that hears every report."""

    def __init__(self, out: pathlib.Path) -> None:
        self.out = out
        self.named: set[str] = set()

    def _name(self, nodeid: str) -> None:
        # xdist's `@group` suffix is no part of the id a developer can run.
        if "::" in nodeid:
            nodeid = pytest_slow_ratchet.strip_group(nodeid)
        # A test that fails in its call and again in its teardown is one red test.
        if nodeid in self.named:
            return
        self.named.add(nodeid)
        # Opened per name, so the line is on disk before the next test and no buffer holds it.
        with self.out.open("a", encoding="utf-8") as handle:
            handle.write(nodeid.replace("\n", " ") + "\n")

    def pytest_runtest_logreport(self, report: pytest.TestReport) -> None:
        if report.failed:
            self._name(report.nodeid)

    def pytest_collectreport(self, report: pytest.CollectReport) -> None:
        if report.failed:
            self._name(report.nodeid)


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption(
        OPTION, default=None, metavar="PATH", help="append each red test's node id to PATH at once"
    )


def pytest_configure(config: pytest.Config) -> None:
    raw = config.getoption(OPTION)
    if raw and not hasattr(config, "workerinput"):
        config.pluginmanager.register(RedNames(pathlib.Path(raw)), "rediacc-red-names")


# --------------------------------------------------------------------------- in the gate


class _Watch:
    def __init__(self, path: pathlib.Path, say: Callable[[str], None]) -> None:
        self.path = path
        self.say = say
        self.offset = 0
        self.count = 0
        self.unreadable = False

    def drain(self) -> None:
        """Print the names written since the last look, whole lines only."""
        try:
            with self.path.open("rb") as handle:
                handle.seek(self.offset)
                data = handle.read()
        except FileNotFoundError:
            return
        except OSError as exc:
            # Said once; the suite's own output still names every red test at the end.
            if not self.unreadable:
                self.unreadable = True
                self.say("pytest-red: the names cannot be read while the suite runs (%s)" % exc)
            return
        data = data[: data.rfind(b"\n") + 1]
        self.offset += len(data)
        for line in data.decode("utf-8", errors="replace").splitlines():
            self.count += 1
            if self.count <= CAP:
                self.say("pytest-red: %s" % line)


def _say(line: str) -> None:
    print(line, flush=True)


@contextlib.contextmanager
def announce(path: pathlib.Path, say: Callable[[str], None] = _say) -> Iterator[None]:
    """Print the red names written to `path` while the body runs. The caller removes the file an earlier run left, as it does the junit."""
    watch = _Watch(path, say)
    done = threading.Event()

    def poll() -> None:
        while not done.wait(POLL_S):
            watch.drain()

    thread = threading.Thread(target=poll, name="pytest-red-names", daemon=True)
    thread.start()
    try:
        yield
    finally:
        done.set()
        thread.join()
        watch.drain()
        if watch.count > CAP:
            say("pytest-red: and %d more, all named in %s" % (watch.count - CAP, path))
