"""The operator override of a declared bench signer stop (operator ruling ASKED:2026-12-13T08:02Z): `bench_production.asked_age_refusal`, `backup_window_refusal` and `read_backup_timers`."""

from __future__ import annotations

import datetime as dt
import subprocess

import pytest

from rediacc_ci.drills import backup_window, lib
from rediacc_ci.enterprise import proof
from rediacc_ci.ops import bench_production as bp

ASKED = "ASKED:2026-12-13T08:02Z"
SUB = "11111111-2222-4333-8444-555555555555"
EU = [bp.Protected(SUB, "hostinger", "backups", "eu")]


def at(day: int, h: int, m: int = 0) -> int:
    return int(dt.datetime(2026, 12, day, h, m, tzinfo=dt.UTC).timestamp())


def table(now: int, next_at: str = "Mon 2026-12-14 02:00:00 UTC", running: str = "") -> str:
    """A `backup_window.timers_script` answer: the nightly timer, the machine clock `now`, and `running` rows."""
    return (
        "NEXT                        LEFT  LAST                        PASSED  UNIT                             ACTIVATES\n"
        f"{next_at} 17h   Sun 2026-12-13 02:00:00 UTC 7h ago  rediacc-backup-nightly.timer     rediacc-backup-nightly.service\n"
        "\n1 timers listed.\n"
        f"NOW={now}\n"
        f"RUNNING-BEGIN\n{running}RUNNING-END\n"
    )


def reader(text: str, rc: int = 0, seen: list | None = None):
    def read(region: str, machine: str) -> tuple[int, str]:
        if seen is not None:
            seen.append((region, machine))
        return rc, text

    return read


# -- the answer's age -------------------------------------------------------------


def test_a_fresh_answer_is_admitted():
    assert bp.asked_age_refusal(ASKED, at(13, 9)) is None
    assert bp.asked_age_refusal(ASKED, at(14, 8, 2)) is None


def test_an_answer_older_than_a_day_is_refused():
    why = bp.asked_age_refusal(ASKED, at(14, 8, 3))
    assert why
    assert "ask again" in why
    assert bp.asked_age_refusal("ASKED:2026-12-08T13:35Z", at(13, 9))


def test_an_answer_from_the_future_is_refused():
    assert "future" in (bp.asked_age_refusal(ASKED, at(13, 7, 50)) or "")
    # control: inside the skew it is admitted
    assert bp.asked_age_refusal(ASKED, at(13, 7, 58)) is None


@pytest.mark.parametrize(
    "asked", ["", "2026-12-13T08:02Z", "ASKED:2026-13-40T25:99Z", "ASKED:2026-12-13T08:02Z x"]
)
def test_a_malformed_answer_is_refused(asked):
    assert "not an operator answer" in (bp.asked_age_refusal(asked, at(13, 9)) or "")


# -- the backup window ------------------------------------------------------------


def test_a_stop_clear_of_every_backup_is_admitted_and_reads_the_declared_machine():
    seen: list = []
    assert (
        bp.backup_window_refusal("signer-bench-eu", EU, reader(table(at(13, 9)), seen=seen)) is None
    )
    assert seen == [("eu", "hostinger")]


def test_a_backup_timer_inside_the_stop_window_refuses():
    # 01:50: the 02:00 nightly falls inside the ten minute stop plus the lead
    why = bp.backup_window_refusal("signer-bench-eu", EU, reader(table(at(14, 1, 50))))
    assert why
    assert "rediacc-backup-nightly.timer" in why
    assert "hostinger" in why
    # the tail after the last trigger holds too (02:30 is within 45 min of 02:00)
    assert bp.backup_window_refusal("signer-bench-eu", EU, reader(table(at(13, 2, 30))))


def test_the_window_spans_the_whole_stop_budget():
    """A trigger 12 min ahead is outside a bare lead (5 min) but inside the stop budget plus the lead."""
    assert bp.STOP_BUDGET_S + backup_window.LEAD_S > 12 * 60
    assert bp.backup_window_refusal("signer-bench-eu", EU, reader(table(at(14, 1, 48))))
    # control: 20 min ahead is clear
    assert bp.backup_window_refusal("signer-bench-eu", EU, reader(table(at(14, 1, 40)))) is None


def test_a_running_backup_refuses():
    why = bp.backup_window_refusal(
        "signer-bench-eu",
        EU,
        reader(table(at(13, 9), running="rediacc-backup-nightly.service loaded active running\n")),
    )
    assert why
    assert "running" in why


@pytest.mark.parametrize(
    ("rc", "text"),
    [
        (1, ""),
        (0, "garbage with no table"),
        (0, "NEXT LEFT\n0 timers listed.\nNOW=1\nRUNNING-BEGIN\nRUNNING-END\n"),
    ],
)
def test_an_unreadable_schedule_refuses(rc, text):
    assert bp.backup_window_refusal("signer-bench-eu", EU, reader(text, rc=rc))


def test_an_entry_without_a_machine_or_a_signer_outside_the_region_refuses():
    nameless = [bp.Protected(SUB, "", "backups", "eu")]
    assert "names no machine" in (
        bp.backup_window_refusal("signer-bench-eu", nameless, reader(table(at(13, 9)))) or ""
    )
    assert bp.backup_window_refusal("signer-bench-us", EU, reader(table(at(13, 9))))
    assert bp.backup_window_refusal("signer-eu", EU, reader(table(at(13, 9))))


def test_the_default_reader_runs_the_timer_script_through_the_regions_bench_config(monkeypatch):
    calls: list = []

    def fake_run(argv, **_kw):
        calls.append(argv)
        return subprocess.CompletedProcess(argv, 0, "out", "")

    monkeypatch.setattr(bp.subprocess, "run", fake_run)
    assert bp.read_backup_timers("eu", "hostinger") == (0, "out")
    command = backup_window.timers_script()
    assert calls == [
        [
            *lib.raw_read_argv(command),
            "./rdc.sh",
            "--config",
            "eu-bench",
            "term",
            "connect",
            "hostinger",
            "-c",
            command,
        ]
    ]

    def times_out(argv, **_kw):
        raise subprocess.TimeoutExpired(argv, 1)

    monkeypatch.setattr(bp.subprocess, "run", times_out)
    assert bp.read_backup_timers("eu", "hostinger")[0] != 0


# -- the ties to the proof --------------------------------------------------------


def test_the_override_reads_the_environment_name_the_proof_reads():
    assert bp.STOP_ASKED_ENV == proof.PROTECTED_STOP_ASKED_ENV


def test_the_proofs_stop_fits_the_stop_budget():
    """The signer verb's stop: one settle for the named error, then up to two starts each settled (`_restore`); a minute per start for the redeploy."""
    assert 3 * proof.SETTLE_S + 2 * 60 <= bp.STOP_BUDGET_S


# -- rolling per-repo timers (operator ruling ASKED:2026-12-13T08:25Z) ------------------

# hostinger as read 2026-12-13T08:18Z: mail every 5 min, openbao every 4 h, the nightly and the verify jobs.
HOSTINGER = (
    "NEXT                        LEFT     LAST                        PASSED  UNIT                                                        ACTIVATES\n"
    "Sun 2026-12-13 08:20:43 UTC 1min 52s Sun 2026-12-13 08:15:44 UTC 3min ago rediacc-backup-nightly-hot.repo.mail.latest.timer           rediacc-backup-nightly-hot.repo.mail.latest.service\n"
    "Sun 2026-12-13 12:00:24 UTC 3h 41min Sun 2026-12-13 08:00:25 UTC 18min ago rediacc-backup-nightly-hot.repo.openbao.latest.timer        rediacc-backup-nightly-hot.repo.openbao.latest.service\n"
    "Mon 2026-12-14 01:06:00 UTC 16h      Sun 2026-12-13 01:06:00 UTC 7h ago   rediacc-backup-nightly-hot.repo.mail.latest.verify.timer    rediacc-backup-nightly-hot.repo.mail.latest.verify.service\n"
    "Mon 2026-12-14 02:00:00 UTC 17h      Sun 2026-12-13 02:00:10 UTC 6h ago   rediacc-backup-nightly-hot.timer                            rediacc-backup-nightly-hot.service\n"
    "Mon 2026-12-14 05:25:00 UTC 21h      Sun 2026-12-13 05:25:00 UTC 2h ago   rediacc-backup-nightly-hot.verify.timer                     rediacc-backup-nightly-hot.verify.service\n"
    "\n5 timers listed.\nNOW=%d\nRUNNING-BEGIN\n%sRUNNING-END\n"
)


def hostinger(now: int, running: str = "") -> str:
    return HOSTINGER % (now, running)


def test_the_rolling_mail_backup_does_not_block_the_stop():
    # 09:00Z: inside mail's window, an hour past openbao's tail, far from the nightly
    assert bp.backup_window_refusal("signer-bench-eu", EU, reader(hostinger(at(13, 9)))) is None


def test_a_running_rolling_backup_does_not_block_the_stop():
    running = (
        "rediacc-backup-nightly-hot.repo.mail.latest.service loaded active running x\n"
        "4242 unit=rediacc-backup-nightly-hot.repo.mail.latest.service renet backup push mail\n"
    )
    assert (
        bp.backup_window_refusal("signer-bench-eu", EU, reader(hostinger(at(13, 9), running)))
        is None
    )


def test_the_openbao_backup_still_blocks():
    # 08:30Z: within 45 min after openbao at 08:00:25Z
    why = bp.backup_window_refusal("signer-bench-eu", EU, reader(hostinger(at(13, 8, 30))))
    assert why
    assert "openbao" in why


def test_a_nightly_inside_the_window_still_refuses_with_rolling_timers_listed():
    why = bp.backup_window_refusal("signer-bench-eu", EU, reader(hostinger(at(14, 1, 55))))
    assert why
    assert "rediacc-backup-nightly-hot.timer" in why


def test_a_verify_job_inside_the_window_still_refuses():
    why = bp.backup_window_refusal("signer-bench-eu", EU, reader(hostinger(at(14, 5, 20))))
    assert why
    assert "verify" in why


# -- the standing ruling (operator ruling ASKED:2026-12-16T08:40Z) ---------------------


def test_the_standing_ruling_admits_a_declared_bench_signer_clear_of_the_backups():
    assert bp.standing_stop_refusal("signer-bench-eu", EU, reader(table(at(13, 9)))) is None


def test_the_standing_ruling_refuses_inside_a_backup_window():
    why = bp.standing_stop_refusal("signer-bench-eu", EU, reader(table(at(14, 1, 55))))
    assert why
    assert "scheduled backups" in why
    assert bp.CONFIG_REL in why


def test_the_standing_ruling_refuses_an_empty_declaration_without_reading():
    def never(_r, _m):
        raise AssertionError("an empty declaration reads no schedule")

    why = bp.standing_stop_refusal("signer-bench-eu", [], never)
    assert why
    assert "declares no protected subscription" in why


@pytest.mark.parametrize("signer", ["signer-eu", "account-bench", "signer-bench"])
def test_the_standing_ruling_covers_only_bench_signers(signer):
    def never(_r, _m):
        raise AssertionError("a non-bench signer reads no schedule")

    why = bp.standing_stop_refusal(signer, EU, never)
    assert why
    assert "not stopped or cut" in why


def test_the_standing_ruling_admits_an_undeclared_region_without_reading():
    def never(_r, _m):
        raise AssertionError("an undeclared region reads no schedule")

    assert bp.standing_stop_refusal("signer-bench-us", EU, never) is None
