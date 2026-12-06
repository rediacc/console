"""scripts/dev/bws-put-clipboard.py: a secret left behind by a failed shred or a failed clipboard clear is a failed run (review 00800e91.2, 00800e91.3)."""

import importlib.util
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture
def mod():
    spec = importlib.util.spec_from_file_location(
        "bws_put_clipboard", ROOT / "scripts" / "dev" / "bws-put-clipboard.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _run_with(monkeypatch, mod, shred_rc, clear_ok):
    seen = {}

    def fake(cmd, **_kw):
        if cmd[0] == "shred":
            seen["path"] = cmd[-1]
            return subprocess.CompletedProcess(cmd, shred_rc, stdout="", stderr="")
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    monkeypatch.setattr(subprocess, "run", fake)
    monkeypatch.setattr(mod, "clear_clipboard", lambda: clear_ok)
    return mod.store(b"s3cret", ["NAME"]), seen


def test_a_failed_shred_fails_the_run_and_removes_the_file(monkeypatch, mod):
    rc, seen = _run_with(monkeypatch, mod, 1, True)
    assert rc == 1
    assert not Path(seen["path"]).exists()


def test_a_failed_clipboard_clear_fails_the_run(monkeypatch, mod):
    rc, _ = _run_with(monkeypatch, mod, 0, False)
    assert rc == 1


def test_a_clean_store_stays_rc_0(monkeypatch, mod):
    """Control: shred and the clear both worked."""
    rc, _ = _run_with(monkeypatch, mod, 0, True)
    assert rc == 0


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
    cleared = []
    monkeypatch.setattr(mod, "read_clipboard", lambda: b"line one\nline two")
    monkeypatch.setattr(mod, "clear_clipboard", lambda: cleared.append(1) or True)
    assert mod.main(["NAME"]) == 1
    assert cleared == [1]


def test_an_empty_clipboard_is_refused(monkeypatch, mod, capsys):
    monkeypatch.setattr(mod, "read_clipboard", lambda: b"")
    monkeypatch.setattr(mod, "clear_clipboard", lambda: True)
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
    monkeypatch.setattr(mod, "clear_clipboard", lambda: True)
    rc = mod.store(b"s3cret", ["NAME"])
    puts = [c for c in calls if "put" in c]
    return rc, puts


def test_a_missing_entry_is_created_after_the_update_fails(monkeypatch, mod):
    rc, puts = _store_with(monkeypatch, mod, 1, "NAME is not in the store")
    assert rc == 0
    assert ["--update" in c for c in puts] == [True, False]


def test_another_update_failure_creates_nothing_and_fails(monkeypatch, mod):
    """Control: only the missing-entry error falls through to a create."""
    rc, puts = _store_with(monkeypatch, mod, 3, "permission denied")
    assert rc == 3
    assert len(puts) == 1
