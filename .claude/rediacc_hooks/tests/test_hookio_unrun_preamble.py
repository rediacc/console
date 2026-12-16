"""The unrun-writes preamble fails closed in `Event.result` itself (review findings 4fc68529.2 and 9043d173.1).

Every refusal of a Bash event passes through `hookio.Event.result`, whether a test, `dispatch.run_one` or the chain calls it, so the guarantee that a preamble build which raises leaves the refusal text unchanged lives there. The failure is never silent: one line naming the exception type and message goes to the process stderr, apart from the refusal text the event returns.
"""

from __future__ import annotations

import json

from rediacc_hooks import dispatch, hookio, shellscan

REFUSAL = "BLOCKED: the fake guard refused.\n"
PAYLOAD = {"tool_name": "Bash", "tool_input": {"command": "printf x > m.txt; git push"}}


def _event():
    event = hookio.Event(json.dumps(PAYLOAD), cwd=".", env={})
    event.warn_raw(REFUSAL)
    return event


def _boom(*_a, **_k):
    raise RuntimeError("walk exploded")


def test_result_returns_the_refusal_unchanged_when_the_walk_raises_runtime_error(monkeypatch):
    monkeypatch.setattr(shellscan, "unrun_writes_preamble", _boom)
    rc, _out, err = _event().result(hookio.DENY)
    assert rc == hookio.DENY
    assert err == REFUSAL


def test_result_names_the_exception_on_stderr_once(monkeypatch, capsys):
    monkeypatch.setattr(shellscan, "unrun_writes_preamble", _boom)
    _event().result(hookio.DENY)
    lines = [line for line in capsys.readouterr().err.splitlines() if line]
    assert len(lines) == 1, lines
    assert "RuntimeError" in lines[0], lines
    assert "walk exploded" in lines[0], lines


def test_the_dispatcher_path_keeps_the_refusal_and_names_the_exception(monkeypatch, capsys):
    monkeypatch.setattr(shellscan, "unrun_writes_preamble", _boom)
    rc, _out, err = dispatch.guard_result(_event(), hookio.DENY)
    assert (rc, err) == (hookio.DENY, REFUSAL)
    assert "RuntimeError: walk exploded" in capsys.readouterr().err


def test_a_normal_build_still_names_the_write_and_logs_nothing(capsys):
    _rc, _out, err = _event().result(hookio.DENY)
    assert "nothing in this command ran" in err
    assert capsys.readouterr().err == ""
