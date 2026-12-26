"""The deploy that would straddle a backup maintenance run, and the one that would not."""

from __future__ import annotations

import datetime
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import maintenance_window as window

if TYPE_CHECKING:
    import pathlib

CONFIG = 'name = "account-eu"\n[triggers]\ncrons = ["17 * * * *", "0 3 * * *"]\n'


def at(clock: str) -> datetime.datetime:
    return datetime.datetime.fromisoformat("2026-12-25T%s:00+00:00" % clock)


def tree(tmp_path: pathlib.Path, config: str = CONFIG, cron: str = "17 * * * *") -> pathlib.Path:
    source = tmp_path.joinpath(*window.SOURCE)
    source.parent.mkdir(parents=True)
    source.write_text("export const BACKUP_SWEEP_CRON = '%s';\n" % cron)
    (tmp_path / "wrangler.eu.toml").write_text(config)
    return tmp_path / "wrangler.eu.toml"


@pytest.mark.parametrize(
    ("clock", "until"),
    [
        ("09:01", None),
        ("09:03", "09:20"),
        ("09:17", "09:20"),
        ("09:19", "09:20"),
        ("09:20", None),
        ("23:50", None),
    ],
)
def test_the_window_lies_around_the_run(clock: str, until: str | None) -> None:
    free = window.free_from(17, at(clock))
    assert (free and free.strftime("%H:%M")) == until


def test_a_run_early_in_the_next_hour_counts() -> None:
    free = window.free_from(5, at("09:55"))
    assert free is not None
    assert free.strftime("%H:%M") == "10:08"


def test_it_refuses_names_the_time_and_has_a_way_past(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    config = tree(tmp_path)
    assert window.refused(tmp_path, config, {}, at("09:10"))
    said = "".join(capsys.readouterr())
    assert "from 09:20 UTC" in said
    assert window.OVERRIDE in said
    assert not window.refused(tmp_path, config, {window.OVERRIDE: "1"}, at("09:10"))
    assert "show as failed" in "".join(capsys.readouterr())
    assert not window.refused(tmp_path, config, {"CI": "true"}, at("09:10"))
    assert not window.refused(tmp_path, config, {}, at("09:30"))


def test_a_config_that_schedules_no_run_is_let_through(tmp_path: pathlib.Path) -> None:
    config = tree(tmp_path, 'name = "account-eu"\n')
    assert not window.refused(tmp_path, config, {}, at("09:17"))


def test_a_time_it_cannot_read_refuses(tmp_path: pathlib.Path) -> None:
    config = tree(tmp_path, CONFIG.replace("17 * * * *", "*/20 * * * *"), "*/20 * * * *")
    assert window.refused(tmp_path, config, {}, at("09:40"))


def test_every_shared_region_schedules_the_run_the_code_names() -> None:
    root = paths.repo_root()
    for region in ("eu", "us", "asia"):
        config = root / "workers" / "account" / ("wrangler.%s.toml" % region)
        assert window.run_minute(root, config) is not None, region
