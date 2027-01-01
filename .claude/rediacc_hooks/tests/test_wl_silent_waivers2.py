"""Stop-path handlers that waived a broken read without a word, second batch (sweep a43284ad, Depends-On-Lease d778be9d-852).

Batch one (test_wl_silent_waivers.py) fixed the first handlers and added `wl_common.name_failure`. This batch applies it to the stop-path readers in wl_store, wl_loopspeed, wl_armed, wl_planenforce, wl_wake, wl_opshealth, wl_reggate and wl_planrec. Each site keeps its verdict (a read never takes the stop down) and now says on stderr which read it waived.

Every case runs a BROKEN input (a directory where a file should be, a git that cannot spawn, a probe that refuses) and asserts the site is named; its CONTROL runs the same call on an ABSENT input, which is a normal state and must stay silent so the naming cannot flood. A site that returned its default before this batch fails the first half; a site that named a missing file fails the second.
"""

from __future__ import annotations

import json
import os
import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_hooks.tests import wlfix

if TYPE_CHECKING:
    import pathlib

COMMON = wlfix.import_wl("wl_common")
S = wlfix.import_wl("wl_store")
LS = wlfix.import_wl("wl_loopspeed")
AR = wlfix.import_wl("wl_armed")
PE = wlfix.import_wl("wl_planenforce")
WK = wlfix.import_wl("wl_wake")
OH = wlfix.import_wl("wl_opshealth")
RG = wlfix.import_wl("wl_reggate")
PR = wlfix.import_wl("wl_planrec")
CI = wlfix.import_wl("wl_ci")
CORE = wlfix.import_wl("wl_core")


@pytest.fixture(autouse=True)
def fresh():
    COMMON._NAMED_FAILURES.clear()
    yield
    COMMON._NAMED_FAILURES.clear()


def _dir_at(path: pathlib.Path) -> pathlib.Path:
    """A directory where a file should be: `exists()` is true and the read raises IsADirectoryError, an OSError that is not FileNotFoundError."""
    path.mkdir(parents=True, exist_ok=True)
    return path


def _wl(tmp_path):
    return tmp_path / "wl" / "d778be9d.jsonl"


def _git_init(root: pathlib.Path) -> None:
    env = dict(
        os.environ,
        GIT_AUTHOR_NAME="t",
        GIT_AUTHOR_EMAIL="t@t",
        GIT_COMMITTER_NAME="t",
        GIT_COMMITTER_EMAIL="t@t",
    )
    for args in (["init", "-q"], ["commit", "-q", "--allow-empty", "-m", "x"]):
        subprocess.run(["git", "-C", str(root), *args], check=True, env=env, capture_output=True)


# Each case: (id, site named on stderr, call(tmp_path, monkeypatch) that BREAKS the read, call that leaves the input ABSENT).
def _store_tracked(tp, mp):
    mp.setattr(
        S.subprocess, "run", lambda *_a, **_k: (_ for _ in ()).throw(OSError("git cannot spawn"))
    )
    return S._git_tracked_set(tp)


def _store_tracked_ok(tp, _mp):
    return S._git_tracked_set(tp)


def _store_intent(tp, _mp):
    _dir_at(S.intents_path(_wl(tp)))
    return S.live_intent(_wl(tp), "d778be9d")


def _store_state(tp, _mp):
    _dir_at(S.state_path(_wl(tp), "d778be9d"))
    return S.load_state(_wl(tp), "d778be9d")


def _store_read_text(tp, _mp):
    return S._read_text(_dir_at(tp / "t.txt"))


def _store_traps(tp, _mp):
    _dir_at(S.agent_traps_path(tp))
    return S.trap_entries(tp)


def _store_next(tp, _mp):
    _dir_at(S.agent_session_dir(tp, "d778be9d") / "STATE.md")
    return S.agent_next_action(tp, "d778be9d")


def _store_dirs(tp, _mp):
    (tp / "agent").write_text("not a directory")
    return S.agent_session_dirs(tp)


def _loop_git(tp, mp):
    mp.setattr(CORE, "git_cacheable", lambda _a: False)
    mp.setattr(
        LS.subprocess, "run", lambda *_a, **_k: (_ for _ in ()).throw(OSError("git cannot spawn"))
    )
    return LS._git(tp, "status")


def _loop_receipt(tp, _mp):
    _dir_at(tp / LS.RECEIPT_REL)
    return LS.receipt_behind(tp)


def _loop_pending(tp, mp):
    mp.setattr(CI, "cistate_path", lambda _w, _s: _dir_at(tp / "ci-state.json"))
    return LS.pending_run(_wl(tp), "d778be9d")


def _armed_read(tp, _mp):
    return AR.read_json(_dir_at(tp / "r.json"))


def _armed_green(tp, _mp):
    _git_init(tp)
    _dir_at(tp.joinpath(*AR.PREPUSH_RECEIPT_REL))
    return AR.receipt_green_for_head(tp)


def _enf_read(tp, _mp):
    return PE._read_text(tp, _dir_at(tp / "p.md").name)


def _enf_dep(tp, mp):
    mp.setattr(PE.PO, "context", lambda _r: (_ for _ in ()).throw(OSError("graph unreadable")))
    return PE.dependency_box(tp, [("agent/plans/PLAN-x.md", 1, None)])


def _wake_lock(tp, mp):
    mp.setattr(WK, "lock_dir", lambda: tp)
    _dir_at(tp / "me1.json")
    return WK.read_lock("me1")


def _wake_pid(_tp, mp):
    def kill(_pid, _sig):
        raise PermissionError("not ours")

    mp.setattr(WK.os, "kill", kill)
    return WK.is_waker_pid(4242)


def _ops_recent(tp, _mp):
    _dir_at(OH.cache_dir(tp) / OH.LAST_NAME)
    return OH.recent_attempt(tp, 1000.0)


def _ops_lockrec(tp, _mp):
    return OH.lock_record(_dir_at(tp / "lock"))


def _ops_guard(tp, _mp):
    OH.cache_dir(tp).parent.mkdir(parents=True, exist_ok=True)
    OH.cache_dir(tp).write_text("a file where the cache dir belongs")
    return OH._guarded(tp, lambda: "ran", "default")


def _reg_scripts(tp, _mp):
    _dir_at(tp / "package.json")
    return RG.package_scripts(tp)


def _reg_lock(tp, _mp):
    _dir_at(tp.joinpath(*RG.LOCK_REL))
    return RG._manifest_entries(tp)


def _reg_verdict(tp, mp):
    logs = tp / "logs"
    verdicts = tp / "verdicts.json"
    sha = "a" * 8
    verdicts.write_text(
        json.dumps({"p": {"hash": sha, "exit": 0, "log": "l.log", "log_sha256": "x"}})
    )
    _dir_at(logs / "l.log")
    mp.setattr(RG, "_verdict_path", lambda _r: verdicts)
    mp.setattr(RG, "_log_dir", lambda _r: logs)
    return RG.recorded_verdict(tp, "p", sha)


def _reg_refresh(tp, _mp):
    _dir_at(tp / RG.QUEUE_REL)
    return RG._hook_refresh_only(tp, RG.QUEUE_REL)


def _rec_scripts(tp, _mp):
    _dir_at(tp / "package.json")
    return PR._package_scripts(tp)


def _rec_traps(tp, _mp):
    _dir_at(tp / PR.TRAPS_REL)
    return PR._trap_ids(tp)


def _rec_index(tp, _mp):
    _dir_at(tp / PR.INDEX_REL)
    return PR.why_index(tp)


CASES = [
    ("store.git_tracked_set", "wl_store._git_tracked_set", _store_tracked, _store_tracked_ok),
    (
        "store.live_intent",
        "wl_store.live_intent",
        _store_intent,
        lambda tp, _mp: S.live_intent(_wl(tp), "d778be9d"),
    ),
    (
        "store.load_state",
        "wl_store.load_state",
        _store_state,
        lambda tp, _mp: S.load_state(_wl(tp), "d778be9d"),
    ),
    (
        "store.read_text",
        "wl_store._read_text",
        _store_read_text,
        lambda tp, _mp: S._read_text(tp / "absent.txt"),
    ),
    (
        "store.trap_entries",
        "wl_store.trap_entries",
        _store_traps,
        lambda tp, _mp: S.trap_entries(tp),
    ),
    (
        "store.next_action",
        "wl_store.agent_next_action",
        _store_next,
        lambda tp, _mp: S.agent_next_action(tp, "d778be9d"),
    ),
    (
        "store.session_dirs",
        "wl_store.agent_session_dirs",
        _store_dirs,
        lambda tp, _mp: S.agent_session_dirs(tp),
    ),
    ("loopspeed.git", "wl_loopspeed._git", _loop_git, None),
    (
        "loopspeed.receipt_behind",
        "wl_loopspeed.receipt_behind",
        _loop_receipt,
        lambda tp, _mp: LS.receipt_behind(tp),
    ),
    ("loopspeed.pending_run", "wl_loopspeed.pending_run", _loop_pending, None),
    (
        "armed.read_json",
        "wl_armed.read_json",
        _armed_read,
        lambda tp, _mp: AR.read_json(tp / "absent.json"),
    ),
    ("armed.receipt_green", "wl_armed.receipt_green_for_head", _armed_green, None),
    (
        "planenforce.read_text",
        "wl_planenforce._read_text",
        _enf_read,
        lambda tp, _mp: PE._read_text(tp, "absent.md"),
    ),
    ("planenforce.dependency_box", "wl_planenforce.dependency_box", _enf_dep, None),
    ("wake.read_lock", "wl_wake.read_lock", _wake_lock, None),
    ("wake.is_waker_pid", "wl_wake.is_waker_pid", _wake_pid, None),
    (
        "opshealth.recent_attempt",
        "wl_opshealth.recent_attempt",
        _ops_recent,
        lambda tp, _mp: OH.recent_attempt(tp, 1000.0),
    ),
    (
        "opshealth.lock_record",
        "wl_opshealth.lock_record",
        _ops_lockrec,
        lambda tp, _mp: OH.lock_record(tp / "absent"),
    ),
    ("opshealth.guarded", "wl_opshealth._guarded", _ops_guard, None),
    (
        "reggate.package_scripts",
        "wl_reggate.package_scripts",
        _reg_scripts,
        lambda tp, _mp: RG.package_scripts(tp),
    ),
    (
        "reggate.manifest_entries",
        "wl_reggate._manifest_entries",
        _reg_lock,
        lambda tp, _mp: RG._manifest_entries(tp),
    ),
    ("reggate.recorded_verdict", "wl_reggate.recorded_verdict", _reg_verdict, None),
    (
        "reggate.hook_refresh_only",
        "wl_reggate._hook_refresh_only",
        _reg_refresh,
        lambda tp, _mp: RG._hook_refresh_only(tp, RG.QUEUE_REL),
    ),
    (
        "planrec.package_scripts",
        "wl_planrec._package_scripts",
        _rec_scripts,
        lambda tp, _mp: PR._package_scripts(tp),
    ),
    ("planrec.trap_ids", "wl_planrec._trap_ids", _rec_traps, lambda tp, _mp: PR._trap_ids(tp)),
    ("planrec.why_index", "wl_planrec.why_index", _rec_index, lambda tp, _mp: PR.why_index(tp)),
]


@pytest.mark.parametrize(("name", "site", "broken", "absent"), CASES, ids=[c[0] for c in CASES])
def test_broken_read_is_named_and_absent_stays_silent(
    name, site, broken, absent, tmp_path, monkeypatch, capsys
):
    bt = tmp_path / "broken"
    bt.mkdir()
    broken(bt, monkeypatch)
    err = capsys.readouterr().err
    assert site in err, err
    assert "read failed" in err
    if absent is None:
        return
    monkeypatch.undo()
    COMMON._NAMED_FAILURES.clear()
    at = tmp_path / "absent"
    at.mkdir()
    absent(at, monkeypatch)
    assert capsys.readouterr().err == "", (
        name + ": an ABSENT input is a normal state and must stay silent"
    )


def test_verdicts_are_unchanged_by_the_naming(tmp_path, monkeypatch):
    """The naming never changes what a site returns: each keeps its pass default (every call gets its own root, so one plant cannot shadow the next)."""
    roots = iter(tmp_path / ("r%d" % i) for i in range(20))

    def run(fn):
        root = next(roots)
        root.mkdir()
        return fn(root, monkeypatch)

    assert run(_store_intent) == (None, None)
    assert run(_store_state) == {}
    assert run(_store_read_text) is None
    assert run(_store_traps) == []
    assert run(_rec_scripts) == {}
    assert run(_rec_traps) == set()
    assert run(_rec_index) == {}
    assert run(_reg_scripts) == {}
    assert run(_ops_recent) is False
    assert run(_ops_guard) == "default"
    assert run(_wake_pid) is False


def test_a_vanished_process_is_silent_but_a_refused_probe_is_named(monkeypatch, capsys):
    """is_waker_pid: ProcessLookupError (the process is gone) is the normal answer and stays silent; PermissionError is a probe that could not judge and is named."""

    def gone(_pid, _sig):
        raise ProcessLookupError("no such process")

    monkeypatch.setattr(WK.os, "kill", gone)
    assert WK.is_waker_pid(4242) is False
    assert capsys.readouterr().err == ""
