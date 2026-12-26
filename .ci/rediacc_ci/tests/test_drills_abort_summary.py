"""A drill that dies mid-run still ends in a summary that names why.

vm:check judged "rc=1 with no summary line" when a drill's `except SystemExit` / error path returned without printing the table. Each drill's `main` now routes those paths through `Drill.abort`. The tests drive each real `main` with its run body replaced by one that raises, and read the summary off stdout; the control drives a passing run and pins its summary.
"""

from __future__ import annotations

import typing

import pytest

from rediacc_ci.drills import (
    backup,
    backup_check_trigger,
    backup_elite_compose,
    backup_onprem,
    universe,
)
from rediacc_ci.drills import (
    license as license_drill,
)

if typing.TYPE_CHECKING:
    from collections.abc import Callable


def _patch_backup(mp: pytest.MonkeyPatch, body: Callable[..., int]) -> Callable[[], int]:
    mp.setattr(backup, "validate_legs", lambda _opts: True)
    mp.setattr(backup, "disposable_store_error", lambda _opts: [])
    mp.setattr(backup.Backup, "run_all", body)
    mp.setattr(backup.Backup, "teardown_hook", lambda _self: None)
    mp.setattr(backup_check_trigger, "record_drill", lambda *_a, **_k: None)
    return lambda: backup.main([])


def _patch_onprem(mp: pytest.MonkeyPatch, body: Callable[..., int]) -> Callable[[], int]:
    mp.setattr(backup_onprem.OnPrem, "run_all", body)
    mp.setattr(backup_check_trigger, "record_drill", lambda *_a, **_k: None)
    return lambda: backup_onprem.main([])


def _patch_elite(mp: pytest.MonkeyPatch, body: Callable[..., int]) -> Callable[[], int]:
    mp.setattr(backup_elite_compose.EliteCompose, "run_all", body)
    return lambda: backup_elite_compose.main([])


def _patch_license(mp: pytest.MonkeyPatch, body: Callable[..., int]) -> Callable[[], int]:
    mp.setattr(license_drill.License, "run_all", body)
    mp.setattr(license_drill.License, "teardown_hook", lambda _self: None)
    return lambda: license_drill.main([])


def _patch_universe(mp: pytest.MonkeyPatch, body: Callable[..., int]) -> Callable[[], int]:
    mp.setattr(universe.Universe, "setup_sandbox", body)
    return lambda: universe.main([])


PATCHERS = {
    "backup": _patch_backup,
    "backup_onprem": _patch_onprem,
    "backup_elite_compose": _patch_elite,
    "license": _patch_license,
    "universe": _patch_universe,
}


def _raiser(exc: BaseException) -> Callable[..., int]:
    def body(*_args: object, **_kwargs: object) -> int:
        raise exc

    return body


@pytest.mark.parametrize("name", sorted(PATCHERS))
@pytest.mark.parametrize(
    ("exc", "needle"),
    [
        (SystemExit(1), "the drill stopped before its assertions finished (exit 1)"),
        (OSError("disk gone"), "the drill stopped before its assertions finished: disk gone"),
    ],
    ids=["system-exit", "os-error"],
)
def test_aborted_drill_prints_a_summary_naming_the_reason(
    name: str,
    exc: BaseException,
    needle: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    run = PATCHERS[name](monkeypatch, _raiser(exc))
    rc = run()
    out = capsys.readouterr().out
    assert rc != 0
    assert "summary ===" in out, out
    assert "FAIL" in out
    assert needle in out, out


@pytest.mark.parametrize("name", sorted(PATCHERS))
def test_clean_exit_zero_adds_no_failure_row(
    name: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Control: `SystemExit(0)` is not an abort, so no abort row appears."""
    run = PATCHERS[name](monkeypatch, _raiser(SystemExit(0)))
    rc = run()
    out = capsys.readouterr().out
    assert rc == 0
    assert "stopped before its assertions finished" not in out


def test_passing_drill_summary_is_unchanged(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Control: a run that finishes keeps its own table, one summary, no abort row."""

    def body(self: backup_onprem.OnPrem, *_a: object, **_k: object) -> int:
        drill = self.d
        drill.assert_equal("a", "a", "the one assertion")
        return drill.summary()

    run = _patch_onprem(monkeypatch, body)
    rc = run()
    out = capsys.readouterr().out
    assert rc == 0
    assert out.count("summary ===") == 1
    assert "PASS  the one assertion" in out
    assert "1 assertions: 1 passed, 0 failed" in out
    assert "stopped before" not in out
