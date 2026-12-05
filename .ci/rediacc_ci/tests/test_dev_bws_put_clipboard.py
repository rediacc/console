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
