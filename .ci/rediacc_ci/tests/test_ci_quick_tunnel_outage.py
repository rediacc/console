"""The wrapper of the breakpoint lifecycle test: an outage of Cloudflare passes with a warning, and nothing else does."""

from __future__ import annotations

import os
import sys
import typing

import pytest

from rediacc_ci.ci import quick_tunnel_outage as outage

if typing.TYPE_CHECKING:
    import pathlib

NEVER = (
    "✗ tunnel URL https://a-b.trycloudflare.com never answered in 180s (transport never came up)\n"
)


def test_only_a_name_that_never_existed_is_an_outage() -> None:
    gone = [3] * outage.MIN_ANSWERS
    assert outage.is_outage(NEVER, gone, registered=True)
    assert not outage.is_outage(NEVER, gone, registered=False)
    # CONTROLS: a record once, too few answers, none, and a failure of another kind.
    assert not outage.is_outage(NEVER, [*gone, 0], registered=True)
    assert not outage.is_outage(NEVER, gone[1:], registered=True)
    assert not outage.is_outage(NEVER, [], registered=True)
    assert not outage.is_outage(
        "FAIL: A7 the tunnel still runs after the stop\n", gone, registered=True
    )


def test_the_newest_published_name_is_read(tmp_path: pathlib.Path) -> None:
    assert outage.published_host(tmp_path) is None
    (tmp_path / "logs").mkdir()
    (tmp_path / "logs" / "cloudflared.log").write_text(
        "INF |  https://one-two.trycloudflare.com  |\n", encoding="utf-8"
    )
    assert outage.published_host(tmp_path) == "one-two.trycloudflare.com"
    later = tmp_path / "a-later.log"
    later.write_text("https://three-four.trycloudflare.com\n", encoding="utf-8")
    os.utime(later, (4e9, 4e9))
    assert outage.published_host(tmp_path) == "three-four.trycloudflare.com"


@pytest.mark.parametrize(
    ("status", "registered", "want"),
    # CONTROLS: a name that exists, and a tunnel that Cloudflare never took.
    [(3, True, 0), (0, True, 1), (3, False, 1)],
)
def test_a_failed_test_passes_only_in_an_outage(
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    capfd: pytest.CaptureFixture[str],
    status: int,
    registered: bool,
    want: int,
) -> None:
    folder = tmp_path / "breakpoint"
    folder.mkdir()
    (folder / "cf.log").write_text(
        "https://a-b.trycloudflare.com\n%s\n" % (outage.REGISTERED if registered else ""),
        encoding="utf-8",
    )
    monkeypatch.setenv("RUNNER_TEMP", str(tmp_path))
    monkeypatch.setattr(outage, "INTERVAL_S", 0.01)
    monkeypatch.setattr(outage, "lookup", lambda _host: status)
    script = "import time; time.sleep(3); print(%r, end=''); raise SystemExit(1)" % NEVER
    assert outage.main(["--", sys.executable, "-c", script]) == want
    assert ("::warning" in capfd.readouterr().out) is (want == 0)


def test_a_green_test_stays_green_and_another_red_keeps_its_code(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("RUNNER_TEMP", str(tmp_path))
    assert outage.main(["--", sys.executable, "-c", "pass"]) == 0
    assert outage.main(["--", sys.executable, "-c", "raise SystemExit(4)"]) == 4
    assert outage.main([]) == 2
