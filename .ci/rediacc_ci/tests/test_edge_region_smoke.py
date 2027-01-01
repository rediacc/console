"""The real-edge smoke of one region (PLAN-account-api-health S2): a stub origin, a stub sender and a rollback record."""

from __future__ import annotations

import json
import subprocess
from typing import TYPE_CHECKING, Any

from rediacc_ci.deploy import edge_region_smoke as edge
from rediacc_ci.well_known import ACCOUNT_DEFAULT_ORIGIN

if TYPE_CHECKING:
    import pathlib

    import pytest

GREEN = {
    "/account/api/v1/health": 200,
    "/account/api/v1/.well-known/server-info": 200,
    "/account/api/v1/portal/me": 401,
    "/account/api/v1/telemetry/config": 200,
}
ROLLBACK = {
    "1_console_executor": "EXECUTOR-OFF-CMD",
    "3_account": "WORKER-ROLLBACK-CMD",
    "4_d1": "D1-RESTORE-CMD",
}


def fetch_for(answers: dict[str, int]):
    def fetch(url: str) -> tuple[int, str]:
        path = url.split("rediacc.test", 1)[1]
        code = answers.get(path, 404)
        return code, f"stub body {code}"

    return fetch


class Sender:
    def __init__(self) -> None:
        self.calls: list[tuple[Any, ...]] = []

    def __call__(self, *args: Any) -> dict[str, Any]:
        self.calls.append(args)
        return {"sent": True, "message_id": "MSG-1", "error": ""}


def run(answers: dict[str, int], tmp_path: pathlib.Path) -> tuple[int, Sender]:
    record = tmp_path / "record.json"
    record.write_text(json.dumps({"rollback": ROLLBACK}), encoding="utf-8")
    sender = Sender()
    argv = [
        "--region",
        "eu",
        "--origin",
        "https://eu.rediacc.test",
        "--record",
        str(record),
        "--attempts",
        "2",
    ]
    rc = edge.main(argv, fetch=fetch_for(answers), sleep=lambda _s: None, notify=sender)
    return rc, sender


def test_a_green_origin_sends_nothing(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    rc, sender = run(GREEN, tmp_path)
    assert rc == 0
    assert sender.calls == []
    assert "eu green" in capsys.readouterr().out


def test_a_500_on_portal_me_mails_once_prints_the_rollback_and_exits_1(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    rc, sender = run({**GREEN, "/account/api/v1/portal/me": 500}, tmp_path)
    out = capsys.readouterr().out
    assert rc == 1
    assert len(sender.calls) == 1
    region, route, status, excerpt, rollback = sender.calls[0]
    assert (region, route, status) == ("eu", "/account/api/v1/portal/me", 500)
    assert "stub body 500" in excerpt
    assert rollback == ROLLBACK
    for command in ROLLBACK.values():
        assert command in out
    assert "NO rollback was run" in out
    assert "MSG-1" in out


def test_no_rollback_command_is_executed(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(*_a: Any, **_k: Any) -> None:
        raise AssertionError("the smoke ran a subprocess")

    monkeypatch.setattr(subprocess, "run", boom)
    monkeypatch.setattr(subprocess, "Popen", boom)
    rc, _sender = run({**GREEN, "/account/api/v1/health": 500}, tmp_path)
    assert rc == 1


def test_a_failed_send_is_printed_and_still_exits_1(
    capsys: pytest.CaptureFixture[str],
) -> None:
    def failing(*_a: Any) -> dict[str, Any]:
        return {"sent": False, "message_id": "", "error": "SES answered 403"}

    rc = edge.main(
        ["--region", "eu", "--origin", "https://eu.rediacc.test", "--attempts", "1"],
        fetch=fetch_for({**GREEN, "/account/api/v1/portal/me": 500}),
        sleep=lambda _s: None,
        notify=failing,
    )
    out = capsys.readouterr().out
    assert rc == 1
    assert "NOT sent: SES answered 403" in out
    assert "deploy_record before" in out


def test_a_raising_mailer_still_prints_the_rollback_and_exits_1(
    capsys: pytest.CaptureFixture[str],
) -> None:
    def raising(*_a: Any) -> dict[str, Any]:
        raise RuntimeError("ingest down")

    rc = edge.main(
        ["--region", "eu", "--origin", "https://eu.rediacc.test", "--attempts", "1"],
        fetch=fetch_for({**GREEN, "/account/api/v1/portal/me": 500}),
        sleep=lambda _s: None,
        notify=raising,
    )
    out = capsys.readouterr().out
    assert rc == 1
    assert "NOT sent: RuntimeError: ingest down" in out
    assert "deploy_record before" in out


def test_regions_json_resolves_the_production_origin() -> None:
    assert edge.region_origin("eu") == ACCOUNT_DEFAULT_ORIGIN


def test_a_bad_argument_exits_2(tmp_path: pathlib.Path) -> None:
    sender = Sender()
    origin = "https://eu.rediacc.test"
    assert edge.main(["--region", "nowhere"], notify=sender) == 2
    assert edge.main(["--region", "eu", "--origin", "ftp://x"], notify=sender) == 2
    assert edge.main(["--region", "eu", "--attempts", "0"], notify=sender) == 2
    missing = str(tmp_path / "none")
    assert (
        edge.main(["--region", "eu", "--origin", origin, "--record", missing], notify=sender) == 2
    )
    assert sender.calls == []
