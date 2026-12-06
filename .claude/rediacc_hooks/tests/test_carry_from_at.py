"""Review 004b0e11.3: the carried_at seam of block_unverified_push keeps the reason a carry file could not be read."""

from __future__ import annotations

import importlib.util
import pathlib

GUARD = pathlib.Path(__file__).resolve().parents[1] / "guards" / "block_unverified_push.py"


def _guard():
    spec = importlib.util.spec_from_file_location("bup_carry_from_at", GUARD)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_a_read_failure_keeps_its_own_why():
    guard = _guard()
    tree = "a" * 40
    got, why = guard._carry_from_at(lambda _t: (None, "git could not read x at aaaa (boom)"), tree)
    assert got is None
    assert why == "git could not read x at aaaa (boom)"


def test_bare_none_and_text_still_work():
    guard = _guard()
    tree = "a" * 40
    got, why = guard._carry_from_at(lambda _t: None, tree)
    assert got is None
    assert "has no" in why
    # CONTROL: valid text, bare or as a (text, None) pair, parses to the same value.
    bare = guard._carry_from_at(lambda _t: "{}", tree)
    paired = guard._carry_from_at(lambda _t: ("{}", None), tree)
    assert bare == paired
