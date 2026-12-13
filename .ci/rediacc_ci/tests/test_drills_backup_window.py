"""The backup-window guard: timer table parse plus the clock gives a verdict (finding #5ec68285)."""

from __future__ import annotations

import datetime as dt
import subprocess

from rediacc_ci.drills import backup_window as bw

TABLE = (
    "NEXT                        LEFT  LAST                        PASSED  UNIT                             ACTIVATES\n"
    "Fri 2026-11-06 02:00:00 UTC 2h    Thu 2026-11-05 02:00:00 UTC 22h ago rediacc-backup-nightly-hot.timer rediacc-backup-nightly-hot.service\n"
    "Fri 2026-11-06 12:00:00 UTC 12h   n/a                         n/a     apt-daily.timer                  apt-daily.service\n"
    "n/a                         n/a   n/a                         n/a     rediacc-backup-weekly.timer      rediacc-backup-weekly.service\n"
    "\n3 timers listed.\n"
    "RUNNING-BEGIN\nRUNNING-END\n"
)


def with_running(*rows: str) -> str:
    return TABLE.replace("RUNNING-BEGIN\n", "RUNNING-BEGIN\n" + "".join(r + "\n" for r in rows))


def at(h: int, m: int, s: int = 0, day: int = 6) -> int:
    return int(dt.datetime(2026, 11, day, h, m, s, tzinfo=dt.UTC).timestamp())


def test_parse_keeps_only_backup_timers_and_skips_na() -> None:
    rows = bw.parse_timers(TABLE)
    assert [r.unit for r in rows] == [
        "rediacc-backup-nightly-hot.timer",
        "rediacc-backup-weekly.timer",
    ]
    assert rows[0].triggers == [at(2, 0), at(2, 0, day=5)]
    assert rows[1].triggers == []


def test_two_minutes_before_the_trigger_refuses_and_names_the_next_window() -> None:
    clear, why = bw.window_verdict(TABLE, at(1, 58))
    assert not clear
    assert "rediacc-backup-nightly-hot.timer at 2026-11-06 02:00:00Z" in why
    assert "next clear time 2026-11-06 02:45:01Z" in why


def test_window_edges() -> None:
    # A zero run budget leaves only the 5 minute lead.
    assert bw.window_verdict(TABLE, at(1, 54, 59), run_s=0)[0]
    assert not bw.window_verdict(TABLE, at(1, 55), run_s=0)[0]
    assert not bw.window_verdict(TABLE, at(2, 45))[0]
    assert bw.window_verdict(TABLE, at(2, 45, 1))[0]


def test_the_run_budget_widens_the_lead() -> None:
    assert bw.RUN_BUDGET_S == 30 * 60
    assert not bw.window_verdict(TABLE, at(1, 50))[0]
    assert not bw.window_verdict(TABLE, at(1, 25))[0]
    assert bw.window_verdict(TABLE, at(1, 24, 59))[0]
    assert bw.window_verdict(TABLE, at(1, 50), run_s=0)[0]


def test_a_running_adhoc_service_refuses_with_no_timer_near() -> None:
    text = with_running("rediacc-backup-adhoc.service loaded active running Backup adhoc")
    clear, why = bw.window_verdict(text, at(9, 0))
    assert not clear
    assert "rediacc-backup-adhoc.service" in why


def test_a_seed_process_refuses() -> None:
    text = with_running("4242 renet backup snapshot --repo demo")
    assert not bw.window_verdict(text, at(9, 0))[0]
    assert bw.window_verdict(TABLE, at(9, 0))[0]


def test_running_check_can_be_skipped_for_the_callers_own_snapshot() -> None:
    text = with_running("4242 renet backup snapshot --repo demo")
    assert bw.window_verdict(text, at(9, 0), run_s=0, check_running=False)[0]


def test_missing_markers_refuse() -> None:
    assert not bw.window_verdict(TABLE.replace("RUNNING-END\n", ""), at(9, 0))[0]


def test_the_script_has_the_markers_and_the_service_listing() -> None:
    script = bw.timers_script()
    assert script.index("RUNNING-BEGIN") < script.index("list-units") < script.index("RUNNING-END")
    assert "--state=activating,active,deactivating" in script
    assert "systemctl is-active" not in script


def test_zero_timers_refuse_when_a_timer_is_required() -> None:
    bare = "NEXT LEFT\nNOW=%d\nRUNNING-BEGIN\nRUNNING-END\n" % at(9, 0)
    assert bw.window_verdict(bare, require_timer=False)[0]
    assert not bw.window_verdict(bare, require_timer=True)[0]


def test_machine_verdict_refuses_a_failed_read() -> None:
    assert not bw.machine_verdict(lambda _c: (255, ""))[0]
    assert not bw.machine_verdict(lambda _c: (0, TABLE + "NOW=%d\n" % at(1, 58)))[0]


def test_the_last_trigger_counts_too() -> None:
    # NEXT already moved a day on; LAST is 02:00 today and the run is still inside its tail.
    table = TABLE.replace("Fri 2026-11-06 02:00:00 UTC 2h ", "Sat 2026-11-07 02:00:00 UTC 2h ")
    table = table.replace("Thu 2026-11-05", "Fri 2026-11-06")
    assert not bw.window_verdict(table, at(2, 30))[0]
    assert bw.window_verdict(table, at(3, 0), run_s=0)[0]


def test_now_comes_from_the_machine_read() -> None:
    assert bw.parse_now(TABLE + "NOW=%d\n" % at(1, 58)) == at(1, 58)
    assert not bw.window_verdict(TABLE + "NOW=%d\n" % at(1, 58))[0]
    assert bw.window_verdict(TABLE + "NOW=%d\n" % at(9, 0))[0]


def test_unchecked_reads_refuse() -> None:
    assert not bw.window_verdict("", at(9, 0))[0]
    assert not bw.window_verdict(TABLE)[0]  # no NOW= line
    local = TABLE.replace("UTC 2h ", "CET 2h ", 1)
    assert not bw.window_verdict(local, at(9, 0))[0]


def test_no_backup_timer_on_a_read_table_is_clear() -> None:
    other = TABLE.splitlines()[0] + "\nFri 2026-11-06 12:00:00 UTC 12h n/a n/a apt-daily.timer a\n"
    other += "RUNNING-BEGIN\nRUNNING-END\n"
    assert bw.window_verdict(other, at(2, 0))[0]


def test_a_failed_unit_listing_is_not_reported_as_a_running_backup() -> None:
    clear, why = bw.window_verdict(with_running("LIST-UNITS-FAILED"), at(9, 0))
    assert not clear
    assert "a backup is running" not in why
    assert "unit listing failed" in why


def test_the_next_clear_time_is_outside_every_window_not_only_the_first() -> None:
    # A 02:50 timer beside the 02:00 one: its window opens at 02:15, so clearing the 02:00 tail at 02:45:01 lands inside it.
    table = TABLE.replace(
        "n/a                         n/a   n/a                         n/a     rediacc-backup-weekly.timer",
        "Fri 2026-11-06 02:50:00 UTC 2h    n/a                         n/a     rediacc-backup-weekly.timer",
    )
    clear, why = bw.window_verdict(table, at(1, 58))
    assert not clear
    assert "next clear time 2026-11-06 03:35:01Z" in why
    assert bw.window_verdict(table, at(3, 35, 1))[0]


def test_an_impossible_date_in_a_stamp_refuses_without_raising() -> None:
    table = TABLE.replace("2026-11-06 02:00:00 UTC 2h ", "2026-13-06 02:00:00 UTC 2h ", 1)
    clear, why = bw.window_verdict(table, at(9, 0))
    assert not clear
    assert "unchecked" in why


# A rolling per-repo timer: mail:latest fires every 5 minutes (hostinger, 2026-11-16).
MAIL = (
    "NEXT                        LEFT LAST                        PASSED UNIT                                            ACTIVATES\n"
    "Mon 2026-11-16 07:30:43 UTC 4min Mon 2026-11-16 07:25:43 UTC 1min ago rediacc-backup-nightly-hot.repo.mail.latest.timer rediacc-backup-nightly-hot.repo.mail.latest.service\n"
    "Tue 2026-11-17 02:00:00 UTC 18h  Mon 2026-11-16 02:00:00 UTC 5h ago   rediacc-backup-nightly-hot.timer                 rediacc-backup-nightly-hot.service\n"
    "RUNNING-BEGIN\nRUNNING-END\n"
)
NOON = int(dt.datetime(2026, 11, 16, 7, 26, 41, tzinfo=dt.UTC).timestamp())


def test_a_rolling_timer_on_repo_a_does_not_block_repo_b() -> None:
    clear, why = bw.window_verdict(MAIL, NOON, repo="demo-heartbeat")
    assert clear, why


def test_the_target_repos_own_imminent_backup_still_refuses() -> None:
    for repo in ("mail", "mail:latest"):
        clear, why = bw.window_verdict(MAIL, NOON, repo=repo)
        assert not clear
        assert "repo.mail.latest.timer at 2026-11-16 07:30:43Z" in why


def test_a_fork_tag_is_not_covered_by_another_tags_timer() -> None:
    assert bw.window_verdict(MAIL, NOON, repo="mail:pre-dms17")[0]


def test_the_machine_wide_nightly_still_blocks_every_repo() -> None:
    at_nightly = int(dt.datetime(2026, 11, 17, 1, 58, tzinfo=dt.UTC).timestamp())
    clear, why = bw.window_verdict(MAIL, at_nightly, repo="demo-heartbeat")
    assert not clear
    assert "rediacc-backup-nightly-hot.timer at 2026-11-17 02:00:00Z" in why


def test_another_repos_unreadable_timer_stamp_does_not_refuse_the_target() -> None:
    """Review 89135e69.2: a timer of another repo whose stamp is not UTC is not judged for `repo`, as the docstring says."""
    cet = MAIL.replace("Mon 2026-11-16 07:30:43 UTC", "Mon 2026-11-16 08:30:43 CET", 1)
    clear, why = bw.window_verdict(cet, NOON, repo="demo-heartbeat")
    assert clear, why
    # Controls: the repo that timer covers, and a run with no repo, still refuse on it.
    clear, why = bw.window_verdict(cet, NOON, repo="mail")
    assert not clear
    assert "not a readable UTC time" in why
    assert "not a readable UTC time" in bw.window_verdict(cet, NOON)[1]


def test_without_a_repo_the_rolling_timer_still_blocks() -> None:
    assert not bw.window_verdict(MAIL, NOON)[0]


def test_another_repos_running_service_does_not_block_but_the_targets_does() -> None:
    other = MAIL.replace(
        "RUNNING-BEGIN\n",
        "RUNNING-BEGIN\nrediacc-backup-nightly-hot.repo.mail.latest.service loaded active running x\n",
    )
    assert bw.window_verdict(other, NOON, repo="demo-heartbeat")[0]
    assert not bw.window_verdict(other, NOON, repo="mail")[0]


def test_another_repos_running_process_is_judged_by_its_unit_not_its_pid() -> None:
    """Sibling sweep of a93345b3be: a process row starts with its pid, so the repo filter read the pid as the unit and every repo's process blocked every other repo."""
    unit = "rediacc-backup-nightly-hot.repo.mail.latest.service"
    other = MAIL.replace(
        "RUNNING-BEGIN\n", "RUNNING-BEGIN\n4242 unit=%s renet backup push mail\n" % unit
    )
    assert bw.window_verdict(other, NOON, repo="demo-heartbeat")[0]
    assert not bw.window_verdict(other, NOON, repo="mail")[0]


def test_a_backup_process_with_no_unit_blocks_every_repo() -> None:
    proc = MAIL.replace("RUNNING-BEGIN\n", "RUNNING-BEGIN\n4242 renet backup snapshot x\n")
    assert not bw.window_verdict(proc, NOON, repo="demo-heartbeat")[0]


def test_require_timer_counts_the_timers_of_other_repos() -> None:
    only_mail = "\n".join([*MAIL.splitlines()[:2], "RUNNING-BEGIN", "RUNNING-END"]) + "\n"
    clear, why = bw.window_verdict(only_mail, NOON, repo="demo-heartbeat", require_timer=True)
    assert clear, why


# ------------------------------------------------------------------ rolling per-repo timers (operator ruling ASKED:2026-12-13T08:25Z)

ROLLING = (
    "NEXT                        LEFT  LAST                        PASSED  UNIT                                              ACTIVATES\n"
    "Fri 2026-11-06 12:05:00 UTC 5min  Fri 2026-11-06 12:00:00 UTC 0s ago  rediacc-backup-nightly-hot.repo.mail.latest.timer rediacc-backup-nightly-hot.repo.mail.latest.service\n"
    "Fri 2026-11-06 16:00:00 UTC 4h    Fri 2026-11-06 08:00:00 UTC 4h ago  rediacc-backup-nightly-hot.repo.openbao.latest.timer rediacc-backup-nightly-hot.repo.openbao.latest.service\n"
    "Fri 2026-11-06 12:20:00 UTC 20min Fri 2026-11-06 12:00:00 UTC 0s ago  rediacc-backup-nightly-hot.repo.mail.latest.verify.timer rediacc-backup-nightly-hot.repo.mail.latest.verify.service\n"
    "Sat 2026-11-07 02:00:00 UTC 14h   Fri 2026-11-06 02:00:00 UTC 10h ago rediacc-backup-nightly-hot.timer rediacc-backup-nightly-hot.service\n"
    "\n4 timers listed.\nRUNNING-BEGIN\nRUNNING-END\n"
)


def test_only_a_short_period_per_repo_backup_is_rolling() -> None:
    rows = {r.unit: bw.is_rolling(r) for r in bw.parse_timers(ROLLING)}
    assert rows == {
        "rediacc-backup-nightly-hot.repo.mail.latest.timer": True,
        "rediacc-backup-nightly-hot.repo.openbao.latest.timer": False,
        "rediacc-backup-nightly-hot.repo.mail.latest.verify.timer": False,
        "rediacc-backup-nightly-hot.timer": False,
    }
    # an n/a stamp leaves the period unknown: not rolling
    na = bw.Timer("rediacc-backup-x.repo.mail.latest.timer", [at(12, 5)], True)
    assert not bw.is_rolling(na)


def test_ignore_rolling_leaves_the_rolling_timer_out_and_says_so() -> None:
    no_verify = "\n".join(ln for ln in ROLLING.splitlines() if ".verify." not in ln) + "\n"
    clear, why = bw.window_verdict(no_verify, at(12, 2), run_s=600, ignore_rolling=True)
    assert clear, why
    assert "ignoring rolling per-repo timer(s) rediacc-backup-nightly-hot.repo.mail.latest" in why
    # control: the default still judges it
    assert not bw.window_verdict(no_verify, at(12, 2), run_s=600)[0]


def test_ignore_rolling_keeps_the_verify_job_and_the_nightly() -> None:
    clear, why = bw.window_verdict(ROLLING, at(12, 2), run_s=600, ignore_rolling=True)
    assert not clear
    assert "repo.mail.latest.verify.timer" in why
    clear, why = bw.window_verdict(ROLLING, at(1, 55, day=7), run_s=600, ignore_rolling=True)
    assert not clear
    assert "rediacc-backup-nightly-hot.timer at 2026-11-07 02:00:00Z" in why


def test_a_running_non_rolling_backup_still_blocks_under_ignore_rolling() -> None:
    no_verify = "\n".join(ln for ln in ROLLING.splitlines() if ".verify." not in ln) + "\n"
    nightly = no_verify.replace(
        "RUNNING-BEGIN\n",
        "RUNNING-BEGIN\nrediacc-backup-nightly-hot.service loaded active running x\n4242 renet backup snapshot x\n",
    )
    assert not bw.window_verdict(nightly, at(12, 2), run_s=600, ignore_rolling=True)[0]
    adhoc = no_verify.replace("RUNNING-BEGIN\n", "RUNNING-BEGIN\n4242 renet backup snapshot x\n")
    assert not bw.window_verdict(adhoc, at(12, 2), run_s=600, ignore_rolling=True)[0]
    mail = no_verify.replace(
        "RUNNING-BEGIN\n",
        "RUNNING-BEGIN\nrediacc-backup-nightly-hot.repo.mail.latest.service loaded active running x\n"
        "4242 unit=rediacc-backup-nightly-hot.repo.mail.latest.service renet backup push mail\n",
    )
    assert bw.window_verdict(mail, at(12, 2), run_s=600, ignore_rolling=True)[0]
    # review b68f265d.1: a process no backup unit runs still blocks beside a rolling service
    stray = mail.replace("RUNNING-END\n", "4343 unit=- renet backup snapshot x\nRUNNING-END\n")
    clear, why = bw.window_verdict(stray, at(12, 2), run_s=600, ignore_rolling=True)
    assert not clear
    assert "4343 unit=-" in why


def test_the_running_read_names_each_backup_process_unit(tmp_path) -> None:
    """Review 48e1a289.1: the process loop runs under bash against a fake /proc and a pgrep shim; each row must carry its cgroup's backup unit, or `unit=-`, and the verdict reads it."""
    proc = tmp_path / "proc"
    rolling = "rediacc-backup-nightly-hot.repo.mail.latest.service"
    for pid, cgroup, argv in (
        ("101", f"0::/system.slice/{rolling}\n", "renet\0backup\0push\0mail\0"),
        ("202", "0::/user.slice/session-1.scope\n", "renet\0backup\0snapshot\0x\0"),
    ):
        (proc / pid).mkdir(parents=True)
        (proc / pid / "cgroup").write_text(cgroup, encoding="utf-8")
        (proc / pid / "cmdline").write_text(argv, encoding="utf-8")
    shim = tmp_path / "bin"
    shim.mkdir()
    (shim / "pgrep").write_text("#!/bin/sh\necho 101\necho 202\n", encoding="utf-8")
    (shim / "pgrep").chmod(0o755)
    out = subprocess.run(
        ["bash", "-c", bw.process_script(str(proc))],
        capture_output=True,
        text=True,
        check=True,
        env={"PATH": f"{shim}:/usr/bin:/bin"},
    ).stdout.splitlines()
    assert out == [
        f"101 unit={rolling} renet backup push mail ",
        "202 unit=- renet backup snapshot x ",
    ]
    assert bw.process_script() in bw.timers_script()
    no_verify = "\n".join(ln for ln in ROLLING.splitlines() if ".verify." not in ln) + "\n"
    mail = no_verify.replace(
        "RUNNING-BEGIN\n", f"RUNNING-BEGIN\n{rolling} loaded active running x\n{out[0]}\n"
    )
    assert bw.window_verdict(mail, at(12, 2), run_s=600, ignore_rolling=True)[0]
    stray = mail.replace("RUNNING-END\n", f"{out[1]}\nRUNNING-END\n")
    assert not bw.window_verdict(stray, at(12, 2), run_s=600, ignore_rolling=True)[0]


def test_a_timer_repeating_inside_its_own_window_names_no_clear_time() -> None:
    """The old message named a clear time from LAST and NEXT alone, which the 5 min mail timer breaks at once."""
    clear, why = bw.window_verdict(ROLLING, at(12, 2), run_s=600)
    assert not clear
    assert "next clear time" not in why
    assert "no clear time: rediacc-backup-nightly-hot.repo.mail.latest.timer" in why
