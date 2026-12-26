"""The account API smoke (PLAN-account-api-health S1): stub HTTP servers answer per route and the real client reads them."""

from __future__ import annotations

import contextlib
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci.deploy import account_api_smoke as smoke

if TYPE_CHECKING:
    from collections.abc import Iterator

GREEN = {
    "/account/api/v1/health": [200],
    "/account/api/v1/.well-known/server-info": [200],
    "/account/api/v1/portal/me": [401],
    "/account/api/v1/telemetry/config": [200],
}


@contextlib.contextmanager
def stub(script: dict[str, list[int]]) -> Iterator[tuple[str, list[str]]]:
    """A local server answering each path from its list of statuses (the last repeats)."""
    seen: list[str] = []
    counts: dict[str, int] = {}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            seen.append(self.path)
            statuses = script.get(self.path, [404])
            index = counts.get(self.path, 0)
            counts[self.path] = index + 1
            code = statuses[min(index, len(statuses) - 1)]
            body = f"stub body for {self.path} answering {code}".encode()
            self.send_response(code)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_args: Any) -> None:
            return None

    server = HTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}", seen
    finally:
        server.shutdown()
        server.server_close()


def no_sleep(_s: float) -> None:
    return None


def test_all_expected_codes_is_green_and_every_route_is_asked() -> None:
    with stub(GREEN) as (origin, seen):
        assert smoke.main(["--origin", origin], sleep=no_sleep) == 0
    assert sorted(seen) == sorted(GREEN)


def test_a_500_on_portal_me_is_red(capsys: pytest.CaptureFixture[str]) -> None:
    script = {**GREEN, "/account/api/v1/portal/me": [500]}
    with stub(script) as (origin, _seen):
        assert smoke.main(["--origin", origin, "--attempts", "2"], sleep=no_sleep) == 1
    out = capsys.readouterr().out
    assert "RED /account/api/v1/portal/me answered 500" in out
    assert "stub body for /account/api/v1/portal/me answering 500" in out
    assert "2 attempt(s)" in out


def test_a_200_on_portal_me_is_red_for_the_wrong_code() -> None:
    script = {**GREEN, "/account/api/v1/portal/me": [200]}
    with stub(script) as (origin, _seen):
        outcomes = smoke.run(origin, attempts=2, sleep=no_sleep)
    assert smoke.failures(outcomes) == ["portal-me answered 200, expected 401"]


def test_a_502_then_401_within_the_retries_is_green() -> None:
    script = {**GREEN, "/account/api/v1/portal/me": [502, 401]}
    waits: list[float] = []
    with stub(script) as (origin, _seen):
        outcomes = smoke.run(origin, attempts=3, wait_s=1.5, sleep=waits.append)
    assert smoke.failures(outcomes) == []
    me = next(o for o in outcomes if o.name == "portal-me")
    assert me.attempts == 2
    assert waits == [1.5]


def test_a_refused_connection_is_red_and_printed(capsys: pytest.CaptureFixture[str]) -> None:
    with stub({}) as (origin, _seen):
        pass
    assert smoke.main(["--origin", origin, "--attempts", "1"], sleep=no_sleep) == 1
    out = capsys.readouterr().out
    assert "answered 0" in out
    assert "ConnectionRefusedError" in out


def test_json_flag_prints_one_object(capsys: pytest.CaptureFixture[str]) -> None:
    with stub(GREEN) as (origin, _seen):
        assert smoke.main(["--origin", origin, "--json"], sleep=no_sleep) == 0
    record = json.loads(capsys.readouterr().out)
    assert record["ok"] is True
    assert [p["name"] for p in record["probes"]] == [p.name for p in smoke.PROBES]


@pytest.mark.parametrize(
    "argv",
    [[], ["--origin", "ftp://x"], ["--origin", "https://x", "--attempts", "0"], ["--bogus"]],
)
def test_a_bad_argument_exits_2(argv: list[str]) -> None:
    assert smoke.main(argv, sleep=no_sleep) == 2


def test_the_body_excerpt_is_capped_at_2_kb() -> None:
    def fetch(_url: str) -> tuple[int, str]:
        return 500, "x" * 10000

    outcomes = smoke.run("https://h", attempts=1, fetch=fetch, sleep=no_sleep)
    assert all(len(o.excerpt) == smoke.BODY_EXCERPT_BYTES for o in outcomes)
