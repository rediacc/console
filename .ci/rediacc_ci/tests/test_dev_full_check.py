"""`scripts/dev/full_check.py`: what may stop a full check before it starts, and when its log is a pass."""

from __future__ import annotations

import importlib.util
import json
import types

import pytest

from rediacc_ci import paths

_SPEC = importlib.util.spec_from_file_location(
    "full_check", paths.from_root("scripts", "dev", "full_check.py")
)
assert _SPEC is not None
assert _SPEC.loader is not None
full_check = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(full_check)

HELD = {"check:a": {"a:one"}}
END = "ci:quick: carried 106, ran 317, wall 2796 s (setup 2 s), exit 1, in the kept clean clone\n"


def test_carried_reads_every_entry_of_a_gate():
    text = json.dumps(
        {
            "carried": [
                {"gate": "check:a", "findings": ["a:one"]},
                {"gate": "check:a", "findings": ["a:two"]},
            ]
        }
    )
    assert full_check.carried(text) == {"check:a": {"a:one", "a:two"}}


def test_the_carried_file_of_the_repo_is_readable():
    assert full_check.carried(full_check.CARRIED.read_text(encoding="utf-8"))


def test_a_carried_finding_is_no_red():
    assert full_check.not_carried("FAIL check:a 3s\n::finding::a:one\n", HELD) == []


def test_a_new_finding_of_a_carried_gate_is_red():
    assert full_check.not_carried(
        "FAIL check:a 3s\n::finding::a:one\n::finding::a:two\n", HELD
    ) == ["check:a: a:two"]


def test_a_carried_gate_that_names_no_finding_is_red():
    assert full_check.not_carried("FAIL check:a 3s\nsegfault\n", HELD) == [
        "check:a: failed for a reason it does not name"
    ]


def test_a_carried_gate_that_crashed_after_its_finding_is_red():
    log = "FAIL check:a 3s\n::finding::a:one\nTraceback (most recent call last):\n"
    assert full_check.not_carried(log, HELD) == ["check:a: failed for a reason it does not name"]


def test_a_gate_listed_twice_is_judged_once():
    assert (
        full_check.not_carried(
            "FAIL check:a 3s\n  ok check:b 1s\nFAIL check:a\n::finding::a:one\n", HELD
        )
        == []
    )


def test_a_gate_without_an_entry_is_red_through_colour_codes():
    assert full_check.not_carried("\x1b[31mFAIL check:b 3s\x1b[0m\n::finding::b:x\n", HELD) == [
        "check:b: the check itself"
    ]


def test_a_finding_under_a_passing_gate_is_not_counted():
    assert (
        full_check.not_carried(
            "FAIL check:a 3s\n::finding::a:one\n  ok check:b 1s\n::finding::b:x\n", HELD
        )
        == []
    )


def test_an_outside_red_without_a_key_still_stops():
    assert full_check.outside("Traceback", 1, {"a:one"}) == ["failed for a reason it does not name"]
    assert full_check.outside("::finding::a:one\n", 1, {"a:one"}) == []
    assert full_check.outside("::finding::a:one\n::finding::a:new\n", 1, {"a:one"}) == ["a:new"]
    assert full_check.outside("all fine", 0, set()) == []
    assert full_check.outside("caught: Traceback (most recent call last)", 0, set()) == []
    assert full_check.outside(
        "::finding::a:one\nTraceback (most recent call last):\n", 1, {"a:one"}
    ) == ["failed for a reason it does not name"]
    assert full_check.outside("::finding::a:one\n", 137, {"a:one"}) == [
        "failed for a reason it does not name"
    ]


def test_only_a_run_that_reached_its_end_can_pass():
    assert full_check.ended(0, END)
    assert full_check.ended(1, "FAIL  check:a  3s\n" + END)
    assert not full_check.ended(1, END), "red, and no check named"
    assert not full_check.ended(5, END), "stopped at a cheap red"
    assert not full_check.ended(1, "npm error\n"), "the runner died"
    assert not full_check.ended(137, END)


def test_records_do_not_count_as_uncommitted_code():
    status = "?? .ci/config/resprofile-baseline.json\n?? private/concierge/\n M scripts/dev/x.py\nR  docs/a.md -> docs/b.md\n"
    assert full_check.dirty(status) == ["scripts/dev/x.py", "docs/b.md"]


def test_a_stop_of_the_state_starts_no_heavy_work(monkeypatch, capsys):
    monkeypatch.setattr(full_check, "ask_state", lambda: ["uncommitted: x"])
    for name in ("ask_outside", "ask_changed", "ask_alone"):
        monkeypatch.setattr(
            full_check, name, lambda *_: (_ for _ in ()).throw(AssertionError("started"))
        )
    assert full_check.pre("base") == 1
    assert "STOP uncommitted: x" in capsys.readouterr().out


def test_every_later_stop_is_printed_together(monkeypatch, capsys):
    monkeypatch.setattr(full_check, "ask_state", list)
    monkeypatch.setattr(full_check, "ask_outside", lambda: ["outside"])
    monkeypatch.setattr(full_check, "ask_changed", lambda _base: ["changed"])
    monkeypatch.setattr(full_check, "ask_alone", lambda _base: ["alone"])
    assert full_check.pre("base") == 1
    out = capsys.readouterr().out
    assert [x for x in ("STOP outside", "STOP changed", "STOP alone") if x not in out] == []


@pytest.mark.parametrize(("code", "moved"), [(0, True), (1, False), (5, False)])
def test_only_a_passed_run_moves_the_base(monkeypatch, tmp_path, code, moved):
    monkeypatch.setattr(full_check, "LAST", tmp_path / "base")
    monkeypatch.setattr(full_check, "pre", lambda _base: 0)
    monkeypatch.setattr(full_check, "last_base", lambda: "b")
    monkeypatch.setattr(full_check, "call", lambda *_a, **_k: (0, "c" * 40))

    def run(_args, stdout, **_kwargs):
        stdout.write(END if code == 0 else "FAIL check:new 1s\n" + END)
        return types.SimpleNamespace(returncode=code)

    monkeypatch.setattr(full_check.subprocess, "run", run)
    assert full_check.main(["run", "--log", str(tmp_path / "log")]) == (0 if moved else 1)
    assert (tmp_path / "base").exists() is moved


def test_a_large_batch_is_left_to_the_full_check_and_a_small_one_is_asked(monkeypatch, tmp_path):
    asked: list[tuple[str, ...]] = []

    def call(*args, **_kwargs):
        if args[0] == "git":
            return 0, "x\n" * size
        asked.append(args)
        return 1, "FAILED one\nmore"

    monkeypatch.setattr(full_check, "call", call)
    monkeypatch.setattr(full_check, "ROOT", tmp_path)
    monkeypatch.setattr(full_check, "SAID", tmp_path / "said.log")
    size = full_check.SMALL_BATCH + 1
    assert full_check.ask_changed("base") == []
    assert not asked
    size = full_check.SMALL_BATCH
    assert "FAILED one" in full_check.ask_changed("base")[0]
    assert (tmp_path / "said.log").read_text(encoding="utf-8") == "FAILED one\nmore"
