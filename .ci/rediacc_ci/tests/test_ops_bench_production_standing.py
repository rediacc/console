"""Standing operator rulings on bench signer stops (operator ruling ASKED:2026-12-16T08:40Z: signer-bench-* stops need no per-day approval, the backup-window check kept): `bench_production.load_standing`, `standing_ruling`, `asked_age_refusal(signer=, standing=)` and `override_refusal`."""

from __future__ import annotations

import datetime as dt
import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.enterprise import proof
from rediacc_ci.ops import bench_production as bp

if TYPE_CHECKING:
    import pathlib

STANDING_ASKED = "ASKED:2026-12-16T08:40Z"
OTHER_ASKED = "ASKED:2026-12-13T08:02Z"
SUB = "11111111-2222-4333-8444-555555555555"
EU = [bp.Protected(SUB, "hostinger", "backups", "eu")]
RULINGS = [bp.StandingRuling(STANDING_ASKED, "signer-bench-*", "no per-day approval")]


def at(day: int, h: int, m: int = 0) -> int:
    return int(dt.datetime(2026, 12, day, h, m, tzinfo=dt.UTC).timestamp())


# 96 h after the standing minute (08:40Z, clear of the table's 02:00Z nightly).
OLD_NOW = at(16, 8, 40) + 96 * 3600


def clear_table(now: int) -> str:
    return (
        "NEXT                        LEFT  LAST                        PASSED  UNIT                             ACTIVATES\n"
        "Mon 2026-12-21 02:00:00 UTC 17h   Sun 2026-12-20 02:00:00 UTC 7h ago  rediacc-backup-nightly.timer     rediacc-backup-nightly.service\n"
        "\n1 timers listed.\n"
        f"NOW={now}\n"
        "RUNNING-BEGIN\nRUNNING-END\n"
    )


def running_table(now: int) -> str:
    return clear_table(now).replace(
        "RUNNING-BEGIN\n", "RUNNING-BEGIN\nrediacc-backup-nightly.service\n"
    )


def reader(text: str):
    return lambda _region, _machine: (0, text)


def no_proof(_signer: str, asked: str) -> str:
    """A transcript proof that never finds the minute: a fresh session holds no earlier answer."""
    return "the override %s is not proven" % asked


def write(tmp_path: pathlib.Path, data: dict) -> pathlib.Path:
    path = tmp_path / "bench-production.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


def refusal(signer: str, asked: str, *, rulings=RULINGS, table=None, prove=no_proof):
    return bp.override_refusal(
        signer,
        asked,
        EU,
        now=OLD_NOW,
        prove=prove,
        timers=reader(table if table is not None else clear_table(OLD_NOW)),
        standing=rulings,
    )


# -- the stop path ----------------------------------------------------------------


def test_a_standing_ruling_admits_a_96h_old_override_for_signer_bench_eu():
    assert refusal("signer-bench-eu", STANDING_ASKED) is None


def test_a_standing_ruling_does_not_cover_a_signer_outside_its_pattern():
    narrow = [bp.StandingRuling(STANDING_ASKED, "signer-bench-us", "us only")]
    why = refusal("signer-bench-eu", STANDING_ASKED, rulings=narrow)
    assert why
    assert "not proven" in why


def test_a_standing_ruling_never_admits_a_production_signer():
    why = refusal("signer-eu", STANDING_ASKED, prove=proof.asked_refusal)
    assert why
    assert "bench signer" in why


def test_a_non_standing_old_override_is_still_refused():
    # control: the transcript proof admits it, the age check alone refuses it
    why = refusal("signer-bench-eu", OTHER_ASKED, prove=lambda _s, _a: "")
    assert why
    assert "ask again" in why


def test_a_running_backup_still_refuses_under_the_standing_ruling():
    why = refusal("signer-bench-eu", STANDING_ASKED, table=running_table(OLD_NOW))
    assert why
    assert "not clear of the scheduled backups" in why


def test_no_ruling_recorded_keeps_the_transcript_proof_and_the_age_check():
    why = refusal("signer-bench-eu", STANDING_ASKED, rulings=[])
    assert why
    assert "not proven" in why


# -- the age check ----------------------------------------------------------------


def test_the_age_check_skips_only_for_a_matching_standing_ruling():
    assert (
        bp.asked_age_refusal(STANDING_ASKED, OLD_NOW, signer="signer-bench-eu", standing=RULINGS)
        is None
    )
    assert "ask again" in (bp.asked_age_refusal(STANDING_ASKED, OLD_NOW) or "")
    assert "ask again" in (
        bp.asked_age_refusal(STANDING_ASKED, OLD_NOW, signer="signer-eu", standing=RULINGS) or ""
    )
    assert "ask again" in (
        bp.asked_age_refusal(OTHER_ASKED, OLD_NOW, signer="signer-bench-eu", standing=RULINGS) or ""
    )


def test_a_standing_ruling_still_refuses_a_minute_in_the_future():
    assert "future" in (
        bp.asked_age_refusal(
            STANDING_ASKED, at(16, 8, 0), signer="signer-bench-eu", standing=RULINGS
        )
        or ""
    )


# -- the declaration ---------------------------------------------------------------


def test_the_recorded_standing_ruling_loads_from_the_repo_declaration():
    rulings = bp.load_standing()
    ruling = bp.standing_ruling("signer-bench-eu", STANDING_ASKED, rulings)
    assert ruling is not None
    assert ruling.signers == "signer-bench-*"
    assert bp.standing_ruling("signer-eu", STANDING_ASKED, rulings) is None


def test_a_declaration_without_standing_rulings_loads_none(tmp_path):
    assert bp.load_standing(write(tmp_path, {"protected": []})) == []


@pytest.mark.parametrize(
    "entry",
    [
        {"asked": "2026-12-16T08:40Z", "signers": "signer-bench-*", "reason": "a reason here"},
        {"asked": STANDING_ASKED, "signers": "signer-*", "reason": "a reason here"},
        {"asked": STANDING_ASKED, "signers": "*", "reason": "a reason here"},
        {"asked": STANDING_ASKED, "signers": "signer-bench-*", "reason": ""},
        {"asked": "ASKED:2026-13-16T08:40Z", "signers": "signer-bench-*", "reason": "a reason"},
        "not an object",
    ],
)
def test_a_malformed_standing_ruling_fails_closed(tmp_path, entry):
    path = write(tmp_path, {"protected": [], "standing_stop_rulings": [entry]})
    with pytest.raises(bp.ProductionRefusalError):
        bp.load_standing(path)


def test_a_standing_list_that_is_not_a_list_fails_closed(tmp_path):
    with pytest.raises(bp.ProductionRefusalError):
        bp.load_standing(write(tmp_path, {"protected": [], "standing_stop_rulings": {}}))
