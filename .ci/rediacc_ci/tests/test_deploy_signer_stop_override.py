"""`deploy_signer.stop_refusal`, `stop_signer` and `cut_region` for a declared bench signer: the standing ruling (ASKED:2026-12-16T08:40Z) admits a stop and a cut with no answer and no age limit, still clear of the scheduled backups and never over an empty or unreadable declaration; every other name keeps the fresh-answer path (ASKED:2026-12-13T08:02Z) and a production signer stays refused; and a stop that fails restarts."""

from __future__ import annotations

import datetime as dt
import json

import pytest

from rediacc_ci.deploy import deploy_signer as ds
from rediacc_ci.enterprise import proof
from rediacc_ci.ops import bench_production as bp

ASKED = "ASKED:2026-12-13T08:02Z"
KEYS = {
    "CLOUDFLARE_API_TOKEN": "t",
    "ACCOUNT_ED25519_PRIVATE_KEY": "k",
    "ACCOUNT_ED25519_PUBLIC_KEY": "p",
}
SUB = "11111111-2222-4333-8444-555555555555"


def here():
    return [bp.Protected(SUB, "hostinger", "production licences", "eu")]


def elsewhere():
    return [bp.Protected(SUB, "hostinger", "production licences", "us")]


def at(day: int, h: int, m: int = 0) -> float:
    return dt.datetime(2026, 12, day, h, m, tzinfo=dt.UTC).timestamp()


def table(now: float) -> str:
    return (
        "NEXT                        LEFT  LAST                        PASSED  UNIT                             ACTIVATES\n"
        "Mon 2026-12-14 02:00:00 UTC 17h   Sun 2026-12-13 02:00:00 UTC 7h ago  rediacc-backup-nightly.timer     rediacc-backup-nightly.service\n"
        f"\n1 timers listed.\nNOW={int(now)}\nRUNNING-BEGIN\nRUNNING-END\n"
    )


class FakeRun:
    """Wrangler: `secret list` answers `listed`, every other call exits `rc`."""

    def __init__(self, rc: int = 0, listed: tuple[str, ...] = ("ACCOUNT_ED25519_PUBLIC_KEY",)):
        self.calls: list[list[str]] = []
        self.rc, self.listed = rc, listed

    def __call__(self, argv, _cwd, _stdin):
        self.calls.append(list(argv))
        if "list" in argv:
            return ds.Result(0, json.dumps([{"name": n} for n in self.listed]), "")
        return ds.Result(self.rc, "", "")

    def deletes(self) -> int:
        return len([c for c in self.calls if "delete" in c])


@pytest.fixture(autouse=True)
def _world(monkeypatch, tmp_path):
    """09:00Z on the ruling's day, hostinger's nightly at 02:00Z, and this session's transcript holding the answer."""
    monkeypatch.setattr(ds.wrangler, "require", lambda _cwd, _env=None: list(ds.wrangler.ARGV))
    monkeypatch.setattr(bp, "clock", lambda: at(13, 9))
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (0, table(at(13, 9))))
    ask = {
        "timestamp": "2026-12-13T08:00:00.000Z",
        "message": {"content": [{"type": "tool_use", "name": "AskUserQuestion", "id": "toolu_q"}]},
    }
    answer = {
        "timestamp": "2026-12-13T08:02:10.000Z",
        "message": {"content": [{"type": "tool_result", "tool_use_id": "toolu_q"}]},
    }
    path = tmp_path / "session.jsonl"
    path.write_text("".join(json.dumps(r) + "\n" for r in (ask, answer)), encoding="utf-8")
    monkeypatch.setattr(proof, "session_transcript", lambda: str(path))


def test_a_bench_signer_with_a_stale_answer_is_still_admitted_under_the_standing_ruling(
    monkeypatch,
):
    """The answer is not read for a bench signer: a day-old one neither refuses nor is needed."""
    monkeypatch.setattr(bp, "clock", lambda: at(14, 9))
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (0, table(at(14, 9))))
    run = FakeRun()
    assert ds.stop_refusal("signer-bench-eu", asked=ASKED, protected=here) == ""
    ds.stop_signer("signer-bench-eu", asked=ASKED, run=run, env=KEYS, protected=here)
    ds.cut_region("eu", asked=ASKED, run=run, env=KEYS, protected=here)
    assert run.deletes() == 2


def test_a_valid_override_clear_of_the_backups_is_admitted():
    run = FakeRun()
    assert ds.stop_refusal("signer-bench-eu", asked=ASKED, protected=here) == ""
    ds.stop_signer("signer-bench-eu", asked=ASKED, run=run, env=KEYS, protected=here)
    assert run.deletes() == 1


def test_a_backup_inside_the_stop_window_is_refused(monkeypatch):
    # the machine's own clock reads 01:55Z: the 02:00Z nightly falls inside the stop
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (0, table(at(14, 1, 55))))
    run = FakeRun()
    reason = ds.stop_refusal("signer-bench-eu", asked=ASKED, protected=here)
    assert "scheduled backups" in reason
    assert "hostinger" in reason
    with pytest.raises(proof.LabError, match="scheduled backups"):
        ds.stop_signer("signer-bench-eu", asked=ASKED, run=run, env=KEYS, protected=here)
    assert run.calls == []


def test_an_unreadable_schedule_is_refused(monkeypatch):
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (255, ""))
    assert "unchecked" in ds.stop_refusal("signer-bench-eu", asked=ASKED, protected=here)


def test_the_override_admits_the_eu_cut_under_the_same_answer():
    """Operator ruling ASKED:2026-12-13T08:25Z: the eu cut is admitted under the same clear window and answer."""
    run = FakeRun()
    ds.cut_region("eu", asked=ASKED, run=run, env=KEYS, protected=here)
    assert run.deletes() == 1


def test_the_cut_is_refused_with_a_nightly_inside_the_window(monkeypatch):
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (0, table(at(14, 1, 55))))
    run = FakeRun()
    with pytest.raises(proof.LabError, match="scheduled backups"):
        ds.cut_region("eu", asked=ASKED, run=run, env=KEYS, protected=here)
    assert run.calls == []


def test_a_cut_that_raises_still_restarts(monkeypatch):
    started: list[str] = []
    monkeypatch.setattr(ds, "start_signer", lambda signer, **_kw: started.append(signer))
    with pytest.raises(proof.LabError, match="exited 1"):
        ds.cut_region("eu", asked=ASKED, run=FakeRun(rc=1), env=KEYS, protected=here)
    assert started == ["signer-bench-eu"]


def test_a_cut_of_an_unprotected_region_needs_no_override():
    run = FakeRun()
    ds.cut_region("eu", run=run, env=KEYS, protected=elsewhere)
    assert run.deletes() == 1


@pytest.mark.parametrize(
    ("rc", "listed", "said"),
    [
        (1, ("ACCOUNT_ED25519_PUBLIC_KEY",), "exited 1"),
        (0, (ds.PRIVATE_KEY,), "still holds"),
    ],
)
def test_a_stop_that_raises_still_restarts(monkeypatch, rc, listed, said):
    started: list[str] = []
    monkeypatch.setattr(ds, "start_signer", lambda signer, **_kw: started.append(signer))
    run = FakeRun(rc=rc, listed=listed)
    with pytest.raises(proof.LabError, match=said) as err:
        ds.stop_signer("signer-bench-eu", asked=ASKED, run=run, env=KEYS, protected=here)
    assert started == ["signer-bench-eu"]
    assert "restarted" in str(err.value)


def test_a_restart_that_fails_names_the_redeploy(monkeypatch):
    def broken(_signer, **_kw):
        raise proof.LabError("deploy refused")

    monkeypatch.setattr(ds, "start_signer", broken)
    with pytest.raises(proof.LabError, match="deploy_signer --target bench-eu"):
        ds.stop_signer("signer-bench-eu", asked=ASKED, run=FakeRun(rc=1), env=KEYS, protected=here)


def test_a_stop_that_holds_does_not_restart(monkeypatch):
    started: list[str] = []
    monkeypatch.setattr(ds, "start_signer", lambda signer, **_kw: started.append(signer))
    ds.stop_signer("signer-bench-eu", asked=ASKED, run=FakeRun(), env=KEYS, protected=here)
    assert started == []


def test_a_stop_that_raises_a_non_lab_error_still_restarts(monkeypatch):
    """Review 902a579f.1: only LabError restarted, so an OSError from wrangler after the delete left the key deleted."""
    started: list[str] = []
    monkeypatch.setattr(ds, "start_signer", lambda signer, **_kw: started.append(signer))

    def failing(_argv, _cwd, _stdin):
        raise OSError("wrangler vanished")

    with pytest.raises(proof.LabError, match="wrangler vanished") as err:
        ds.stop_signer("signer-bench-eu", asked=ASKED, run=failing, env=KEYS, protected=here)
    assert started == ["signer-bench-eu"]
    assert "restarted" in str(err.value)


def test_a_restart_whose_readback_fails_does_not_claim_the_restart_failed(monkeypatch):
    """Review 902a579f.2: start_signer succeeded, the secret read-back raised, and the message said the restart failed."""
    monkeypatch.setattr(ds, "start_signer", lambda _signer, **_kw: None)

    def run(argv, _cwd, _stdin):
        if "list" in argv:
            raise OSError("list broke")
        return ds.Result(1, "", "")

    with pytest.raises(proof.LabError) as err:
        ds.stop_signer("signer-bench-eu", asked=ASKED, run=run, env=KEYS, protected=here)
    text = str(err.value)
    assert "was restarted but its secrets could not be read back" in text
    assert "the restart failed" not in text


# -- a standing ruling recorded in the declaration (operator ruling ASKED:2026-12-16T08:40Z) --

STANDING = "ASKED:2026-12-16T08:40Z"


def _days_later(monkeypatch) -> None:
    """96 h after the standing minute, the nightly long past, and a transcript holding no answer of that day."""
    later = at(20, 8, 40)
    monkeypatch.setattr(bp, "clock", lambda: later)
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (0, table(later)))


def test_a_recorded_standing_ruling_admits_a_days_old_stop_with_no_transcript_answer(monkeypatch):
    _days_later(monkeypatch)
    assert ds.stop_refusal("signer-bench-eu", asked=STANDING, protected=here) == ""
    run = FakeRun()
    ds.stop_signer("signer-bench-eu", asked=STANDING, run=run, env=KEYS, protected=here)
    assert run.deletes() == 1


def test_a_standing_ruling_still_refuses_a_backup_inside_the_stop_window(monkeypatch):
    _days_later(monkeypatch)
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (0, table(at(14, 1, 55))))
    assert "scheduled backups" in ds.stop_refusal("signer-bench-eu", asked=STANDING, protected=here)


def test_a_standing_ruling_never_admits_a_production_signer(monkeypatch):
    _days_later(monkeypatch)
    assert ds.stop_refusal("signer-eu", asked=STANDING, protected=here)


# -- the standing ruling (operator ruling ASKED:2026-12-16T08:40Z) -------------------------


def test_the_standing_ruling_is_recorded_once_and_names_its_minute():
    assert bp.STANDING_STOP_RULING == "ASKED:2026-12-16T08:40Z"


def test_a_bench_signer_stop_and_cut_need_no_answer_under_the_standing_ruling(capsys):
    run = FakeRun()
    assert ds.stop_refusal("signer-bench-eu", protected=here) == ""
    ds.stop_signer("signer-bench-eu", run=run, env=KEYS, protected=here)
    ds.cut_region("eu", run=run, env=KEYS, protected=here)
    assert run.deletes() == 2
    err = capsys.readouterr().err
    assert err.count(bp.STANDING_STOP_RULING) == 2, err
    # control: an unprotected region's stop names no ruling
    ds.stop_signer("signer-bench-eu", run=run, env=KEYS, protected=elsewhere)
    assert bp.STANDING_STOP_RULING not in capsys.readouterr().err


def test_the_standing_ruling_has_no_age_limit(monkeypatch):
    """A week after the ruling, with no answer at all, a clear window still admits the stop."""
    monkeypatch.setattr(bp, "clock", lambda: at(23, 9))
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (0, table(at(23, 9))))
    run = FakeRun()
    assert ds.stop_refusal("signer-bench-eu", protected=here) == ""
    ds.stop_signer("signer-bench-eu", run=run, env=KEYS, protected=here)
    assert run.deletes() == 1


def test_the_standing_ruling_still_refuses_inside_a_backup_window(monkeypatch, capsys):
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (0, table(at(14, 1, 55))))
    run = FakeRun()
    reason = ds.stop_refusal("signer-bench-eu", protected=here)
    assert "scheduled backups" in reason
    # the live-proof recorder holds a step by this mark, so a backup-window refusal is held, not red
    assert "(.ci/config/bench-production.json)" in reason
    with pytest.raises(proof.LabError, match="scheduled backups"):
        ds.stop_signer("signer-bench-eu", run=run, env=KEYS, protected=here)
    with pytest.raises(proof.LabError, match="scheduled backups"):
        ds.cut_region("eu", run=run, env=KEYS, protected=here)
    assert run.calls == []
    assert bp.STANDING_STOP_RULING not in capsys.readouterr().err


def test_the_standing_ruling_still_refuses_an_unreadable_schedule(monkeypatch):
    monkeypatch.setattr(bp, "read_backup_timers", lambda _r, _m: (255, ""))
    assert "unchecked" in ds.stop_refusal("signer-bench-eu", protected=here)


def test_the_standing_ruling_never_lifts_an_empty_or_unreadable_declaration():
    def unreadable(*_a):
        raise bp.ProductionRefusalError("cannot read; the guard fails closed")

    assert "declares no protected subscription" in ds.stop_refusal(
        "signer-bench-eu", protected=list
    )
    assert "fails closed" in ds.stop_refusal("signer-bench-eu", protected=unreadable)
    run = FakeRun()
    for declared in (list, unreadable):
        with pytest.raises(proof.LabError):
            ds.stop_signer("signer-bench-eu", run=run, env=KEYS, protected=declared)
        with pytest.raises(proof.LabError):
            ds.cut_region("eu", run=run, env=KEYS, protected=declared)
    assert run.calls == []


@pytest.mark.parametrize("signer", ["signer-eu", "signer-us", "account-bench", "signer-bench"])
def test_a_non_bench_signer_with_no_answer_is_refused(signer):
    assert "not stopped or cut" in ds.stop_refusal(signer, protected=here)


@pytest.mark.parametrize("signer", ["signer-eu", "signer-us", "account-bench", "signer-bench"])
def test_a_non_bench_signer_with_an_answer_older_than_a_day_is_refused(signer, monkeypatch):
    monkeypatch.setattr(bp, "clock", lambda: at(14, 9))
    reason = ds.stop_refusal(signer, asked=ASKED, protected=here)
    assert "not stopped or cut" in reason


@pytest.mark.parametrize("signer", ["signer-eu", "signer-us", "account-bench", "signer-bench"])
def test_a_production_signer_is_always_refused(signer):
    """Undeclared region, a fresh proven answer, a clear window: a production signer stays refused, and the standing ruling never reaches it."""
    for declared in (here, elsewhere):
        for asked in ("", ASKED):
            assert ds.stop_refusal(signer, asked=asked, protected=declared), (signer, asked)
    run = FakeRun()
    with pytest.raises(proof.LabError, match="not a bench signer"):
        ds.stop_signer(signer, run=run, env=KEYS, protected=here)
    assert run.calls == []
