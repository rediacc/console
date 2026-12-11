"""A shared resolver that cannot load is named, and the pointer it was loaded for is a dead pointer whose reason carries the exception type (SF10 of the silent-failure sweep).

`enforcer_state` loads the sweep's resolver and, when that fails, lets `pointer_problem` load its own and decide. The first failure used to be dropped; it is now one stderr line per sweep, and both dead-pointer reasons name the exception type beside its message.
"""

from __future__ import annotations

import sys
from typing import Any

import pytest

from rediacc_hooks.tests import wlfix

lessons = wlfix.import_wl("wl_lessons")


def boom(_root, _memory_dir=None):
    raise RuntimeError("registry-boom")


@pytest.mark.parametrize("pointer", ["guard:block_x", "gate:check:ci-x", "hook:some-rule"])
def test_an_unloadable_resolver_is_named_and_the_pointer_is_dead(
    monkeypatch, capsys, tmp_path, pointer
):
    monkeypatch.setattr(lessons, "shared_registry", boom)
    assert pointer.partition(":")[0] in lessons.SHARED_KINDS, "FIXTURE BROKEN: not a shared kind"
    got = lessons.enforcer_state(tmp_path, pointer, lessons.Ctx(tmp_path))
    assert got == (False, False, "%s could not be resolved (RuntimeError: registry-boom)" % pointer)
    assert (
        "wl_lessons: shared resolver did not load for %s, resolving without the sweep's copy (RuntimeError: registry-boom)"
        % pointer
        in capsys.readouterr().err
    )


def test_the_failure_is_named_once_per_sweep(monkeypatch, capsys, tmp_path):
    monkeypatch.setattr(lessons, "shared_registry", boom)
    ctx = lessons.Ctx(tmp_path)
    for pointer in ("guard:block_x", "guard:block_y", "hook:some-rule"):
        assert lessons.enforcer_state(tmp_path, pointer, ctx)[0] is False
    assert capsys.readouterr().err.count("shared resolver did not load") == 1


def test_a_failure_that_does_not_repeat_still_leaves_its_line(monkeypatch, capsys, tmp_path):
    """The sweep's load fails and `pointer_problem`'s own succeeds: the verdict is the second load's, and the first failure is still said."""

    ctx_base: Any = lessons.Ctx

    class Flaky(ctx_base):
        def registry(self):
            raise OSError("flaky-boom")

    monkeypatch.setattr(lessons, "pointer_problem", lambda *_a, **_k: None)
    live, _tested, _why = lessons.enforcer_state(tmp_path, "hook:some-rule", Flaky(tmp_path))
    assert live is True
    assert "(OSError: flaky-boom)" in capsys.readouterr().err


def test_classify_keeps_an_unresolvable_pointer_in_rotation(monkeypatch, tmp_path):
    """The caller's safe result: a pointer whose enforcer cannot be read is never retired, and a missing stderr changes nothing."""
    monkeypatch.setattr(lessons, "shared_registry", boom)
    monkeypatch.setattr(sys, "stderr", None)
    row = lessons.classify(tmp_path, "guard:block_x", lessons.Ctx(tmp_path))
    assert row["class"] != "retire-now"
    assert "RuntimeError: registry-boom" in str(row)
