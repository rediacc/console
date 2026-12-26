"""`scripts/dev/bws-put-clipboard.py`: every clean-up step that can fail says so, and a run that left a secret behind exits non-zero.

No real clipboard, shred or bws is touched: `subprocess.run` is replaced by a table keyed on the command's first word, so each case picks which tool is missing, failing or fine.
"""

from __future__ import annotations

import importlib.util
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, cast

import pytest

SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "dev" / "bws-put-clipboard.py"


def _load():
    spec = importlib.util.spec_from_file_location("bws_put_clipboard_under_test", SCRIPT)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture
def mod():
    return _load()


def _fake_run(table: dict, calls: list | None = None):
    """A `subprocess.run` double. `table[cmd0]` is a return code, or an exception to raise; an unlisted tool returns 0."""

    def run(cmd, *_args, **_kwargs):
        if calls is not None:
            calls.append(list(cmd))
        # The bws_env writer is `python -m ...`, named by its interpreter.
        key = "bws" if cmd[0] == sys.executable else cmd[0]
        outcome = table.get(key, 0)
        if isinstance(outcome, BaseException):
            raise outcome
        return subprocess.CompletedProcess(cmd, outcome, stdout="", stderr="")

    return run


def test_clear_without_wl_copy_uses_xclip(mod, monkeypatch):
    """9064d74a.2: a host without wl-copy (X11) clears through xclip instead of crashing."""
    monkeypatch.setattr(mod.subprocess, "run", _fake_run({"wl-copy": FileNotFoundError("wl-copy")}))
    assert mod.clear_clipboard() is None


def test_clear_names_a_failed_wl_copy(mod, monkeypatch):
    """9064d74a.1 and 00800e91.3: a non-zero wl-copy with no xclip to fall back on is reported, naming the tool and its code."""
    monkeypatch.setattr(
        mod.subprocess,
        "run",
        _fake_run({"wl-copy": 1, "xclip": FileNotFoundError("xclip")}),
    )
    reason = mod.clear_clipboard()
    assert reason is not None
    assert "wl-copy" in reason
    assert "rc=1" in reason


def test_clear_with_neither_tool_is_reported(mod, monkeypatch):
    monkeypatch.setattr(
        mod.subprocess,
        "run",
        _fake_run({"wl-copy": FileNotFoundError("wl-copy"), "xclip": FileNotFoundError("xclip")}),
    )
    reason = mod.clear_clipboard()
    assert reason is not None
    assert "wl-copy" in reason
    assert "xclip" in reason


def test_clear_silent_control_when_wl_copy_works(mod, monkeypatch):
    """CONTROL: a working wl-copy is enough, whatever xclip does."""
    monkeypatch.setattr(
        mod.subprocess, "run", _fake_run({"wl-copy": 0, "xclip": FileNotFoundError("xclip")})
    )
    assert mod.clear_clipboard() is None


def test_watch_refuses_to_start_when_the_clipboard_cannot_be_cleared(mod, monkeypatch, capsys):
    """9064d74a.1: a stale clipboard value must never be stored under the first label."""
    monkeypatch.setattr(mod, "clear_clipboard", lambda: "wl-copy --clear failed (rc=1)")

    def boom():
        raise AssertionError("the clipboard was read after a failed clear")

    monkeypatch.setattr(mod, "read_clipboard", boom)
    assert mod.watch(["L:NAME"]) == 1
    assert "could not be cleared" in capsys.readouterr().err


def test_watch_rejects_a_group_with_no_names(mod, monkeypatch, capsys):
    """9064d74a.3: 'LABEL:,' has no name to store under, so the run stops before any copy."""
    monkeypatch.setattr(mod, "clear_clipboard", lambda: None)
    monkeypatch.setattr(mod, "read_clipboard", lambda: pytest.fail("read with no names"))
    assert mod.watch(["LABEL:,"]) == 2
    assert "no names to store" in capsys.readouterr().err


def test_watch_accepts_a_group_with_a_name_control(mod, monkeypatch):
    """CONTROL: a well-formed group still stores."""
    monkeypatch.setattr(mod, "clear_clipboard", lambda: None)
    monkeypatch.setattr(mod, "read_clipboard", lambda: b"secret")
    stored: list[Any] = []
    monkeypatch.setattr(
        mod, "store", lambda value, names: cast("Any", stored).append((value, names)) or 0
    )
    assert mod.watch(["LABEL:A,B"]) == 0
    assert stored == [(b"secret", ["A", "B"])]


def test_store_reports_a_failed_shred(mod, monkeypatch, tmp_path, capsys):
    """00800e91.2: a shred that fails leaves the plaintext; the run says where and exits non-zero."""
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(mod, "clear_clipboard", lambda: None)
    monkeypatch.setattr(mod.subprocess, "run", _fake_run({"shred": 1}))
    rc = mod.store(b"secret", ["NAME"])
    out = capsys.readouterr()
    assert rc != 0
    assert "shred" in out.err
    assert "bws-put-" in out.err
    assert "secret" not in out.out + out.err


def test_store_reports_a_missing_shred(mod, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(mod, "clear_clipboard", lambda: None)
    monkeypatch.setattr(mod.subprocess, "run", _fake_run({"shred": FileNotFoundError("shred")}))
    assert mod.store(b"secret", ["NAME"]) != 0
    assert "shred" in capsys.readouterr().err


def test_store_reports_an_uncleared_clipboard(mod, monkeypatch, tmp_path, capsys):
    """00800e91.3: success lines are not enough when the secret is still on the clipboard."""
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(mod, "clear_clipboard", lambda: "wl-copy --clear failed (rc=1)")
    monkeypatch.setattr(mod.subprocess, "run", _fake_run({}))
    assert mod.store(b"secret", ["NAME"]) != 0
    assert "clipboard still holds the secret" in capsys.readouterr().err


def test_store_silent_control(mod, monkeypatch, tmp_path, capsys):
    """CONTROL: a clean store exits 0, leaves no file and prints nothing on stderr."""
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(mod, "clear_clipboard", lambda: None)
    calls: list = []
    monkeypatch.setattr(mod.subprocess, "run", _fake_run({}, calls))
    assert mod.store(b"secret", ["NAME"]) == 0
    assert capsys.readouterr().err == ""
    assert any(c[0] == "shred" for c in calls)


# Review 00800e91.4-.8: the refusal reasons, the byte count, the untouched value,
# the clipboard cleared on refusal, and the create-after-update fallback.


def test_a_long_single_line_is_refused_for_its_length_not_for_lines(mod):
    reason = mod.one_secret(b"x" * 513)
    assert "513 bytes" in reason
    assert "line" not in reason


def test_a_multi_line_value_is_refused_for_its_lines(mod):
    reason = mod.one_secret(b"abc\ndef")
    assert "several lines" in reason


def test_surrounding_whitespace_is_refused_not_stripped(mod):
    assert "whitespace" in mod.one_secret(b" s3cret")
    assert "whitespace" in mod.one_secret(b"s3cret\t")


def test_one_plain_secret_passes(mod):
    """Control: a single-line value of 512 bytes with no surrounding whitespace."""
    assert mod.one_secret(b"x" * 512) is None
    assert mod.one_secret(b"s3 cret") is None


def test_the_clipboard_read_keeps_spaces_and_drops_only_the_line_end(monkeypatch, mod):
    def fake(cmd, **_kw):
        return subprocess.CompletedProcess(cmd, 0, stdout=b"  s3cret \r\n", stderr=b"")

    monkeypatch.setattr(subprocess, "run", fake)
    assert mod.read_clipboard() == b"  s3cret "


@pytest.mark.parametrize("copied", [b"s3cret\n\n", b"s3cret\r\n\r\n", b"s3cret\n\r\n"])
def test_a_second_trailing_line_end_is_kept_and_refused(monkeypatch, mod, copied):
    """Review 303c825e.1: only ONE trailing line end is dropped; the rest stays and is refused."""
    monkeypatch.setattr(
        subprocess, "run", lambda cmd, **_kw: subprocess.CompletedProcess(cmd, 0, copied, b"")
    )
    value = mod.read_clipboard()
    assert value.startswith(b"s3cret"), value
    assert value != b"s3cret", value
    assert mod.one_secret(value) is not None


@pytest.mark.parametrize("copied", [b"s3cret\n", b"s3cret\r\n", b"s3cret"])
def test_control_one_trailing_line_end_is_dropped(monkeypatch, mod, copied):
    monkeypatch.setattr(
        subprocess, "run", lambda cmd, **_kw: subprocess.CompletedProcess(cmd, 0, copied, b"")
    )
    assert mod.read_clipboard() == b"s3cret"


def test_the_count_is_printed_in_bytes(monkeypatch, mod, capsys):
    monkeypatch.setattr(mod, "read_clipboard", lambda: b"\xc3\xa9t\xc3\xa9")
    monkeypatch.setattr(mod, "store", lambda _value, _names: 0)
    assert mod.main(["NAME"]) == 0
    out = capsys.readouterr().out
    assert "5 bytes" in out
    assert "characters" not in out


def test_a_refused_value_is_cleared_from_the_clipboard(monkeypatch, mod):
    cleared: list[Any] = []
    monkeypatch.setattr(mod, "read_clipboard", lambda: b"line one\nline two")
    monkeypatch.setattr(mod, "clear_clipboard", lambda: cast("Any", cleared).append(1) or None)
    assert mod.main(["NAME"]) == 1
    assert cleared == [1]


def test_an_empty_clipboard_is_refused(monkeypatch, mod, capsys):
    monkeypatch.setattr(mod, "read_clipboard", lambda: b"")
    monkeypatch.setattr(mod, "clear_clipboard", lambda: None)
    assert mod.main(["NAME"]) == 1
    assert "clipboard is empty" in capsys.readouterr().err


def _store_with(monkeypatch, mod, update_rc, update_err):
    calls = []

    def fake(cmd, **_kw):
        calls.append(cmd)
        if cmd[0] == "shred":
            return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
        if "--update" in cmd:
            return subprocess.CompletedProcess(cmd, update_rc, stdout="", stderr=update_err)
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    monkeypatch.setattr(subprocess, "run", fake)
    monkeypatch.setattr(mod, "clear_clipboard", lambda: None)
    rc = mod.store(b"s3cret", ["NAME"])
    puts = [c for c in calls if "put" in c]
    return rc, puts


def test_a_missing_entry_is_created_after_the_update_fails(monkeypatch, mod):
    rc, puts = _store_with(monkeypatch, mod, 1, "NAME is not in the store")
    assert rc == 0
    assert ["--update" in c for c in puts] == [True, False]


def test_another_update_failure_creates_nothing_and_fails(monkeypatch, mod):
    """Control: only the missing-entry error falls through to a create."""
    rc, puts = _store_with(monkeypatch, mod, 1, "permission denied")
    assert rc == 1
    assert len(puts) == 1


@pytest.mark.parametrize("rc", [3, 4])
def test_a_stored_value_is_not_called_failed(monkeypatch, mod, capsys, rc):
    """Bitwarden holds it, so a second copy of another value would be the mistake; the run is red all the same."""
    got, puts = _store_with(monkeypatch, mod, rc, "NAME ci/main/NAME writing failed")
    assert got == rc
    assert len(puts) == 1
    out = capsys.readouterr().out
    assert "NAME: stored. " in out
    assert "FAILED" not in out


def test_store_names_a_leftover_secret_when_the_put_raises(mod, monkeypatch, tmp_path, capsys):
    """Review bcfff6cb.1: a bws put that raises still reports the failed shred and the uncleared clipboard."""
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(mod, "clear_clipboard", lambda: "wl-copy --clear failed (rc=1)")

    def run(cmd, *_a, **_k):
        if cmd[0] == "shred":
            return subprocess.CompletedProcess(cmd, 1, stdout="", stderr="")
        raise RuntimeError("bws put exploded")

    monkeypatch.setattr(mod.subprocess, "run", run)
    with pytest.raises(RuntimeError):
        mod.store(b"secret", ["NAME"])
    err = capsys.readouterr().err
    assert "shred" in err
    assert "clipboard still holds the secret" in err


def test_watch_rejects_a_name_that_looks_like_an_option(mod, monkeypatch, capsys):
    """A name starting with - would reach the bws writer as a flag, so the group is refused before any clear or read."""
    monkeypatch.setattr(
        mod, "clear_clipboard", lambda: pytest.fail("cleared before the groups were checked")
    )
    assert mod.watch(["L:--update"]) == 2
    assert "bad group" in capsys.readouterr().err
