"""The QUEUE.md settings block: reader, writer, solo marker, the `--queue-set` verb and the RQ-SETTINGS finding, the effort level that resolves into it (agent/plans/PLAN-stop-hook-effort.md box E2), its shrink to `effort` alone (agent/plans/PLAN-simple-two-tree-loop.md B5), and the `vm_legs` key ruling R3 of agent/plans/PLAN-local-load-github-feed.md adds beside it (box LG5).

The parser tests drive `wl_planqueue` directly; the verb tests drive the real CLI through `wlfix`; the gate test runs `check_plan_record.py` against a fixture root. Every FIRE has an inverse that differs by one planted fact.
"""

from __future__ import annotations

import dataclasses
import os
import pathlib
import subprocess
import sys
import types
from typing import Any

import pytest

from rediacc_hooks.tests import wlfix

PQ = wlfix.import_wl("wl_planqueue")
REPO = pathlib.Path(__file__).resolve().parents[3]

HEAD = "# Plan queue\n\nProse with `## Settings` and a ```stop-hook mention inline.\n\n"
TAIL = (
    "## Promoted\n\n"
    "1. agent/plans/PLAN-a.md -- operator pick\n"
    "2. agent/plans/PLAN-b.md -- operator pick -- solo\n"
    "3. agent/plans/PLAN-c.md -- solo, not at the end -- later\n"
    "4. agent/plans/PLAN-d.md -- -- soloish\n"
    "5. agent/plans/PLAN-e.md -- solo\n\n"
    "## Generated\n\n<!-- queue:generated:begin -->\n"
    "1. agent/plans/PLAN-f.md -- P2, approved, not started\n"
    "2. agent/plans/PLAN-g.md -- P2, approved, not started -- solo\n"
    "<!-- queue:generated:end -->\n"
)


def block(body: str) -> str:
    return HEAD + "## Settings\n\nProse.\n\n```stop-hook\n%s\n```\n\n" % body + TAIL


ALL_KEYS = ("effort", "vm_legs", "judge", "cadence", "agent_hint", "agent_pushback")
ONLY_ONES = "the only ones are effort and vm_legs"
# The knobs agent/plans/PLAN-simple-two-tree-loop.md ruling 11 deleted or fixed in code, and the bundle switches the level alone decides: each is refused as a fence line.
RETIRED = (
    "turbo: on",
    "turbo_push: batch-end",
    "batch_size: 3",
    "plan_concurrency: 5",
    "commit_remind_min: 15",
    "backup_push_h: 4",
    "judge: core",
    "cadence: off",
    "agent_hint: off",
    "agent_pushback: off",
    "stop_hook: off",
)
E = wlfix.import_wl("wl_effort")


def test_defaults_when_there_is_no_settings_section():
    got, problems = PQ.settings(HEAD + TAIL)
    assert problems == []
    assert got == PQ.Settings()
    # The fail-safe level is `high`: every check and the full judge, as before the dial existed.
    assert (got.effort, got.cadence, got.agent_hint, got.agent_pushback, got.judge) == (
        "on",
        True,
        True,
        True,
        "full",
    )
    assert got.notes == {}
    assert PQ.settings("") == (PQ.Settings(), [])


# ---- the effort level (agent/plans/PLAN-stop-hook-effort.md E2) ------------------------------------


@pytest.mark.parametrize("level", ["off", "proof", "on"])
def test_every_level_resolves_its_bundle(level):
    got, problems = PQ.settings(block("effort: %s" % level))
    assert problems == []
    want = E.bundle(level)
    assert set(want) == set(E.BUNDLE_TYPES), want  # the table gives every level every switch
    assert got.effort == level
    for key, value in want.items():
        assert getattr(got, key) == value, (level, key)
    assert PQ.sources(block("effort: %s" % level))["judge"] == "effort %s" % level


def test_the_levels_differ_where_the_plan_says_they_do():
    assert E.LEVELS == ("off", "proof", "on")
    by = {lv: PQ.settings(block("effort: %s" % lv))[0] for lv in E.LEVELS}
    assert [by[lv].judge for lv in E.LEVELS] == ["off", "off", "full"]
    assert [by[lv].agent_pushback for lv in E.LEVELS] == [False, False, True]


def test_ultra_is_refused_and_falls_back_to_high():
    """B5: `ultra` left with the throughput knobs, so `effort: ultra` is a problem naming the levels, and the level is the fail-safe one."""
    got, problems = PQ.settings(block("effort: ultra"))
    assert problems == ["%s: effort: expected off|proof|on, got 'ultra'" % PQ.QUEUE_REL]
    assert got.effort == "on"
    with pytest.raises(ValueError, match=r"expected off\|proof\|on, got .ultra."):
        PQ.set_settings(block("effort: off"), {"effort": "ultra"})
    # CONTROL: `effort: off` parses with no problem, and is not the fail-safe level.
    quiet, none = PQ.settings(block("effort: off"))
    assert (quiet.effort, quiet.judge, none) == ("off", "off", [])


@pytest.mark.parametrize("line", RETIRED)
def test_any_key_but_effort_is_refused_by_name_with_the_line_to_delete(line):
    """B5: the fence takes `effort` alone. Any other line is a problem that names the key and the exact line to delete, and changes no value: the level still decides."""
    key = line.split(":")[0]
    got, problems = PQ.settings(block("effort: off\n%s -- operator note" % line))
    assert problems == [
        "%s: %r is not a setting (%s); delete the line `%s -- operator note`"
        % (PQ.QUEUE_REL, key, ONLY_ONES, line)
    ], problems
    assert got == PQ.settings(block("effort: off"))[0]
    assert not hasattr(got, "turbo")
    # CONTROL: the same block without the line is clean.
    assert PQ.settings(block("effort: off"))[1] == []


def test_a_turbo_fence_is_refused_by_name_and_quiets_nothing():
    got, problems = PQ.settings(block("turbo: on"))
    assert any("'turbo' is not a setting" in p and "`turbo: on`" in p for p in problems), problems
    assert got == PQ.Settings()  # no `effort:` line: the fail-safe level, every check


def test_an_empty_value_drops_the_effort_line_so_high_decides():
    text = block("effort: off -- why")
    new = PQ.set_settings(text, {"effort": ""})
    assert "effort:" not in new
    got, problems = PQ.settings(new)
    assert (got.effort, problems) == ("on", [])
    with pytest.raises(ValueError, match="'stop_hook' is not a setting"):
        PQ.set_settings(text, {"stop_hook": ""})


def test_the_dataclass_is_frozen_with_the_contract_fields():
    names = [f.name for f in dataclasses.fields(PQ.Settings)]
    assert names == [*ALL_KEYS, "notes"]
    assert tuple(ALL_KEYS) == PQ.KNOWN_KEYS
    assert PQ.SETTINGS_KEYS == ("effort", "vm_legs")
    assert set(PQ.BUNDLE_KEYS) == set(E.BUNDLE_TYPES)
    settings: Any = PQ.Settings()
    with pytest.raises(dataclasses.FrozenInstanceError):
        settings.effort = "off"


# ---- vm_legs (agent/plans/PLAN-local-load-github-feed.md R3, box LG5) ------------------------------


def test_vm_legs_defaults_to_github_with_no_line_and_no_section():
    assert PQ.VM_LEGS == ("local", "compare", "github")
    assert PQ.Settings().vm_legs == "github"
    assert PQ.settings(HEAD + TAIL)[0].vm_legs == "github"
    assert PQ.settings(block("effort: on"))[0].vm_legs == "github"
    assert PQ.sources(block("effort: on"))["vm_legs"] == "default"


@pytest.mark.parametrize("mode", ["local", "compare", "github"])
def test_vm_legs_parses_each_mode_and_keeps_its_note(mode):
    got, problems = PQ.settings(block("effort: off\nvm_legs: %s -- operator pick" % mode))
    assert problems == []
    assert (got.vm_legs, got.effort) == (mode, "off")
    assert got.notes == {"vm_legs": "operator pick"}
    assert PQ.sources(block("vm_legs: %s" % mode))["vm_legs"] == "QUEUE.md"
    # The effort level still decides the bundle: a vm_legs line changes no other switch.
    assert (
        dataclasses.replace(got, vm_legs="github", notes={}) == PQ.settings(block("effort: off"))[0]
    )


def test_a_bad_vm_legs_value_is_a_problem_and_reads_as_github():
    got, problems = PQ.settings(block("effort: on\nvm_legs: remote"))
    assert problems == ["%s: vm_legs: expected local|compare|github, got 'remote'" % PQ.QUEUE_REL]
    assert got.vm_legs == "github"
    with pytest.raises(ValueError, match=r"expected local\|compare\|github"):
        PQ.set_settings(block("effort: on"), {"vm_legs": "remote"})


def test_set_settings_writes_a_vm_legs_line_beside_effort_and_touches_nothing_else():
    text = block("effort: off -- pause: a break")
    new = PQ.set_settings(text, {"vm_legs": "local"})
    lo, hi = fence_span(text)
    nlo, nhi = fence_span(new)
    assert (text[:lo], text[hi:]) == (new[:nlo], new[nhi:])
    assert new[nlo:nhi] == "effort: off -- pause: a break\nvm_legs: local\n"
    got, problems = PQ.settings(new)
    assert (got.effort, got.vm_legs, problems) == ("off", "local", [])
    # An empty value removes the line, so the default `github` decides again.
    back = PQ.set_settings(new, {"vm_legs": ""})
    assert "vm_legs" not in back
    assert PQ.settings(back)[0].vm_legs == "github"
    # A new section written for vm_legs alone carries the fail-safe effort line too.
    fresh = PQ.set_settings(HEAD + TAIL, {"vm_legs": "compare"})
    flo, fhi = fence_span(fresh)
    assert fresh[flo:fhi] == "effort: on\nvm_legs: compare\n"


def test_queue_set_writes_vm_legs(wl):
    queue = plant(wl, block("effort: on"))
    got = wl.cli("--queue-set", wlfix.ME, "vm_legs=github")
    assert got.rc == 0, got.err
    assert "vm_legs: github (QUEUE.md)" in got.out, got.out
    assert PQ.settings(queue.read_text(encoding="utf-8")) == (
        dataclasses.replace(PQ.settings(block("effort: on"))[0], vm_legs="github"),
        [],
    )
    bad = wl.cli("--queue-set", wlfix.ME, "vm_legs=remote")
    assert bad.rc == 2, bad.err
    assert "expected local|compare|github" in bad.err, bad.err


def test_cadence_comes_from_the_level_and_the_env_seam_alone(monkeypatch):
    """The fence takes no `cadence:` line (B5), so the fixtures turn the cadence off through WORKLIST_CADENCE, the twin of WORKLIST_JUDGE (wl_checks.cadence_on): `on` or `off` overrides, any other value is ignored and the level decides."""
    checks = wlfix.import_wl("wl_checks")
    on_level = PQ.settings(block("effort: on"))[0]
    off_level = dataclasses.replace(on_level, cadence=False)
    monkeypatch.delenv("WORKLIST_CADENCE", raising=False)
    assert (checks.cadence_on(on_level), checks.cadence_on(off_level)) == (True, False)
    monkeypatch.setenv("WORKLIST_CADENCE", "off")
    assert checks.cadence_on(on_level) is False
    monkeypatch.setenv("WORKLIST_CADENCE", "on")
    assert checks.cadence_on(off_level) is True
    # CONTROL: a misspelled value is ignored, so the level's value stands either way.
    monkeypatch.setenv("WORKLIST_CADENCE", "Off")
    assert (checks.cadence_on(on_level), checks.cadence_on(off_level)) == (True, False)


def test_effort_parses_and_its_note_is_kept():
    got, problems = PQ.settings(block("effort: off -- quiet for the operator -- with a second one"))
    assert problems == []
    assert (got.effort, got.judge, got.agent_hint) == ("off", "off", False)
    assert got.notes == {"effort": "quiet for the operator -- with a second one"}
    # CONTROL: another level differs, so the test reads the value.
    other, _ = PQ.settings(block("effort: on"))
    assert other != got


@pytest.mark.parametrize("line", ["effort: medium", "effort: ultra", "effort:", "effort: ON"])
def test_a_bad_effort_value_falls_back_to_high(line):
    got, problems = PQ.settings(block(line))
    assert len(problems) == 1, problems
    assert "effort" in problems[0], problems
    assert got == PQ.Settings()


def test_a_duplicate_effort_line_falls_back_to_the_default():
    got, problems = PQ.settings(block("effort: off\neffort: off"))
    assert got.effort == "on"
    assert any("effort" in p and "2 times" in p for p in problems), problems


def test_a_line_that_is_not_key_value_is_a_problem():
    _got, problems = PQ.settings(block("effort off"))
    assert problems
    assert "effort off" in problems[0]


def test_a_second_fence_is_ignored_and_reported():
    text = block("effort: off").replace(
        "## Promoted", "```stop-hook\neffort: off\n```\n\n## Promoted"
    )
    got, problems = PQ.settings(text)
    assert got.effort == "off"  # the first fence wins
    assert any("second" in p for p in problems), problems


def test_a_fence_outside_the_section_is_reported():
    text = HEAD + TAIL + "\n```stop-hook\neffort: off\n```\n"
    got, problems = PQ.settings(text)
    assert got.effort == "on"
    assert any("outside" in p for p in problems), problems


def test_the_section_below_promoted_is_reported_and_not_read():
    text = HEAD + TAIL + "\n## Settings\n\n```stop-hook\neffort: off\n```\n"
    got, problems = PQ.settings(text)
    assert got.effort == "on"  # the fail-safe direction
    assert any("below" in p for p in problems), problems


def test_an_unclosed_fence_and_a_section_without_a_fence_are_reported():
    _g, unclosed = PQ.settings(HEAD + "## Settings\n\n```stop-hook\neffort: off\n\n" + TAIL)
    assert unclosed
    _g, empty = PQ.settings(HEAD + "## Settings\n\nProse only.\n\n" + TAIL)
    assert any("no `stop-hook` fence" in p for p in empty), empty


def test_the_section_does_not_leak_into_the_queue_entries():
    text = block("effort: off")
    assert PQ.entries(text) == (
        [
            "agent/plans/PLAN-a.md",
            "agent/plans/PLAN-b.md",
            "agent/plans/PLAN-c.md",
            "agent/plans/PLAN-d.md",
            "agent/plans/PLAN-e.md",
        ],
        ["agent/plans/PLAN-f.md", "agent/plans/PLAN-g.md"],
    )
    assert PQ.entries(text) == PQ.entries(HEAD + TAIL)  # byte-for-byte the same readers' view


def git(root, *args):
    return subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True
    ).stdout


def test_settings_for_reads_the_working_tree_and_a_rev(tmp_path):
    assert PQ.settings_for(tmp_path) == (PQ.Settings(), [])  # no file: defaults, no problem
    queue = tmp_path / PQ.QUEUE_REL
    queue.parent.mkdir(parents=True)
    queue.write_text(block("effort: off"), encoding="utf-8")
    git(tmp_path, "init", "-q")
    git(tmp_path, "config", "user.email", "t@t")
    git(tmp_path, "config", "user.name", "t")
    git(tmp_path, "add", "-A")
    git(tmp_path, "commit", "-qm", "base")
    queue.write_text(block("effort: off"), encoding="utf-8")
    assert PQ.settings_for(tmp_path)[0].effort == "off"
    at_head, problems = PQ.settings_for(tmp_path, "HEAD")
    assert (at_head.effort, problems) == ("off", [])
    bad, problems = PQ.settings_for(tmp_path, "no-such-rev")
    assert bad == PQ.Settings()
    assert problems
    assert "unreadable" in problems[0]
    queue.write_bytes(b"\xff\xfe not utf-8")
    assert PQ.settings_for(tmp_path)[0] == PQ.Settings()
    assert "unreadable" in PQ.settings_for(tmp_path)[1][0]


def fence_span(text: str) -> tuple[int, int]:
    start = text.index("```stop-hook\n") + len("```stop-hook\n")
    return start, text.index("\n```\n", start) + 1


def test_set_settings_rewrites_only_the_effort_line():
    text = block("effort: off -- old reason\nturbo: off -- a retired line the lead deletes")
    new = PQ.set_settings(text, {"effort": "off"}, note="operator test")
    lo, hi = fence_span(text)
    nlo, nhi = fence_span(new)
    assert (text[:lo], text[hi:]) == (new[:nlo], new[nhi:])  # every other byte identical
    assert new[nlo:nhi] == (
        "effort: off -- operator test\nturbo: off -- a retired line the lead deletes\n"
    )
    got, _problems = PQ.settings(new)
    assert got.effort == "off"
    # The round trip: setting the value already there changes nothing at all.
    assert PQ.set_settings(new, {"effort": "off"}, note="operator test") == new


def test_set_settings_note_policy():
    text = block("effort: off -- reason one")
    assert "reason one" in PQ.set_settings(text, {"effort": "off"})  # unchanged value keeps it
    flipped = PQ.set_settings(text, {"effort": "on"})  # a changed value drops the stale reason
    assert "reason one" not in flipped
    assert "effort: on\n" in flipped


def test_set_settings_drops_later_duplicates_of_the_effort_line():
    text = block("effort: off\neffort: off")
    new = PQ.set_settings(text, {"effort": "off"})
    assert PQ.settings(new) == (PQ.settings(block("effort: off"))[0], [])
    assert new.count("effort:") == 1


def test_set_settings_creates_the_section_above_promoted():
    text = HEAD + TAIL
    new = PQ.set_settings(text, {"effort": "off"}, note="n")
    assert new.index("## Settings") < new.index("## Promoted")
    assert new.startswith(HEAD)
    assert new.endswith(TAIL)
    lo, hi = fence_span(new)
    assert new[lo:hi] == "effort: off -- n\n"
    got, problems = PQ.settings(new)
    assert problems == []
    assert (got.effort, got.notes) == ("off", {"effort": "n"})
    # With no Promoted heading the section is appended.
    bare = PQ.set_settings("# Plan queue\n", {"effort": "off"})
    assert bare.startswith("# Plan queue\n")
    assert PQ.settings(bare)[0].effort == "off"


@pytest.mark.parametrize(
    ("updates", "note"),
    [
        ({"turbo": "on"}, None),
        ({"plan_concurrency": "5"}, None),
        ({"cadence": "off"}, None),
        ({"effort": "ultra"}, None),
        ({"effort": "off"}, "two\nlines"),
    ],
)
def test_set_settings_refuses_what_the_reader_would_reject(updates, note):
    text = block("effort: on")
    with pytest.raises(ValueError, match=r"."):
        PQ.set_settings(text, updates, note)


def test_set_settings_refuses_a_structurally_broken_block():
    below = HEAD + TAIL + "\n## Settings\n\n```stop-hook\neffort: off\n```\n"
    with pytest.raises(ValueError, match="below"):
        PQ.set_settings(below, {"effort": "off"})
    with pytest.raises(ValueError, match="no `stop-hook` fence"):
        PQ.set_settings(HEAD + "## Settings\n\nProse.\n\n" + TAIL, {"effort": "off"})


def test_sources_name_where_each_value_comes_from():
    got = PQ.sources(block("effort: off\nplan_concurrency: 9"))
    assert got == {
        "effort": "QUEUE.md",
        "vm_legs": "default",
        "judge": "effort off",
        "cadence": "effort off",
        "agent_hint": "effort off",
        "agent_pushback": "effort off",
    }
    assert PQ.sources(block("turbo: on"))["effort"] == "default"  # no `effort:` line
    assert set(got) == set(ALL_KEYS)


def test_solo_marker():
    text = block("effort: off")
    assert PQ.solo_plans(text) == {
        "agent/plans/PLAN-b.md",
        "agent/plans/PLAN-e.md",
        "agent/plans/PLAN-g.md",
    }
    # `-- solo` mid-note and `-- soloish` are not the marker.
    assert "agent/plans/PLAN-c.md" not in PQ.solo_plans(text)
    assert "agent/plans/PLAN-d.md" not in PQ.solo_plans(text)
    assert (
        PQ.solo_plans(HEAD + TAIL.replace(" -- solo", "")) == set()
    )  # CONTROL: the marker is the delta


def test_the_live_queue_has_a_clean_block():
    text = (REPO / PQ.QUEUE_REL).read_text(encoding="utf-8")
    got, problems = PQ.settings(text)
    assert problems == [], problems
    src = PQ.sources(text)
    assert src["effort"] == "QUEUE.md", src  # the live block names its level
    # `vm_legs` reads `default` until the lead's `--queue-set` writes its line (box LG5s); no bundle sets it.
    assert set(src.values()) <= {"QUEUE.md", "effort %s" % got.effort, "default"}, src
    assert {k for k, v in src.items() if v == "default"} <= {"vm_legs"}, src
    # No pin on which live entry is solo: PLAN-ci-consolidation's `-- solo` entry was retired with the plan (worklist #7b9fe4f1), and the solo parse is pinned on a fixture in test_wl_queue_progress.
    # NO PIN ON A SWITCH'S VALUE. The level is the operator's to turn, so asserting one here would turn check:ci-pytest red on an operator decision. The block parsing clean, with the level named in the file, is what this test owns.
    assert got.effort in E.LEVELS


# ---- the verb ----------------------------------------------------------------------------------


def plant(wl, body: str) -> pathlib.Path:
    # `--queue-set effort=off` leaves its marker under `git rev-parse --git-common-dir`, so the fixture project must be a real repository.
    wl.git("init", "-q")
    path = wl.proj / PQ.QUEUE_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body, encoding="utf-8")
    return path


def test_queue_set_writes_atomically_prints_git_add_and_never_commits(wl):
    wl.reg_repo()
    queue = plant(wl, block("effort: on -- old"))
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: queue")
    head = wl.git("rev-parse", "HEAD").stdout
    before = queue.read_text(encoding="utf-8")
    got = wl.cli("--queue-set", wlfix.ME, "effort=off", "--", "pause:", "operator", "test")
    assert got.rc == 0, got.err
    assert "effort: off (QUEUE.md) -- pause: operator test" in got.out
    assert "judge: off (effort off)" in got.out
    assert "git add agent/plans/QUEUE.md" in got.out
    after = queue.read_text(encoding="utf-8")
    assert after != before
    settings, problems = PQ.settings(after)
    assert problems == []
    assert settings.effort == "off"
    assert settings.notes["effort"] == "pause: operator test"
    assert wl.git("rev-parse", "HEAD").stdout == head  # no commit was made
    assert wl.git("status", "--porcelain").stdout.strip() == "M agent/plans/QUEUE.md"
    assert not list(queue.parent.glob(".planrec-*")), "an atomic-write temp file was left behind"


@pytest.mark.parametrize(
    "pairs",
    [
        ["effort=medium"],
        [
            "effort=off",
            "turbo=on",
            "--note",
            "pause: x",
        ],  # one good pair must not be written when another is refused
        ["plan_concurrency=25"],
        ["effort=ultra"],
        ["effort"],
        ["effort=off", "effort=off", "--note", "pause: x"],
        ["--oops"],
        ["effort=off", "--note"],
        # The pause level needs its reason (operator ruling ASKED:2026-12-04): bare, with a note that is no pause note, and with an empty reason.
        ["effort=off"],
        ["effort=off", "--note", "operator said so"],
        ["effort=off", "--", "pause:"],
        ["effort=off", "--"],
        # A level of the retired dial is refused by the writer.
        ["effort=quiet", "--note", "pause: x"],
        ["effort=high"],
    ],
)
def test_queue_set_refuses_a_bad_call_and_leaves_the_file_untouched(wl, pairs):
    queue = plant(wl, block("effort: on"))
    before = queue.read_bytes()
    mtime = queue.stat().st_mtime_ns
    got = wl.cli("--queue-set", wlfix.ME, *pairs)
    assert got.rc == 2, (got.rc, got.out, got.err)
    assert "REFUSED" in got.err, got.err
    assert "unchanged" in got.err, got.err
    assert got.out == ""
    assert queue.read_bytes() == before
    assert queue.stat().st_mtime_ns == mtime
    # CONTROL: the same file accepts the one good pair with its pause note.
    assert wl.cli("--queue-set", wlfix.ME, "effort=off", "--", "pause: a break").rc == 0
    assert queue.read_bytes() != before


def test_queue_set_refuses_a_broken_block_and_a_missing_file(wl):
    # setup() writes `effort: on` into QUEUE.md; this case needs the file gone.
    (wl.proj / PQ.QUEUE_REL).unlink(missing_ok=True)
    missing = wl.cli("--queue-set", wlfix.ME, "effort=off", "--", "pause: x")
    assert missing.rc == 2
    assert "unreadable" in missing.err
    assert not (wl.proj / PQ.QUEUE_REL).exists()  # a refusal does not create the file
    queue = plant(wl, HEAD + TAIL + "\n## Settings\n\n```stop-hook\neffort: off\n```\n")
    before = queue.read_bytes()
    got = wl.cli("--queue-set", wlfix.ME, "effort=off", "--", "pause: x")
    assert got.rc == 2
    assert "below" in got.err
    assert queue.read_bytes() == before


def test_queue_set_checks_the_identity_like_the_other_verbs(wl):
    queue = plant(wl, block("effort: on"))
    before = queue.read_bytes()
    foreign = wl.cli("--queue-set", "cafe1234", "effort=off")
    assert foreign.rc != 0, (foreign.rc, foreign.err)
    assert queue.read_bytes() == before
    usage = wl.cli("--queue-set")
    assert usage.rc == 2
    assert "usage: --queue-set" in usage.err


def test_queue_set_bare_prints_values_sources_and_problems(wl):
    plant(wl, block("turbo: on -- operator test\nplan_concurrency: 4"))
    got = wl.cli("--queue-set", wlfix.ME)
    assert got.rc == 0, got.err
    lines = got.out.splitlines()
    assert "judge: full (effort on)" in lines
    assert "effort: on (default)" in lines
    assert any(line.startswith("PROBLEM") and "'turbo' is not a setting" in line for line in lines)
    assert any(line.startswith("PROBLEM") and "`plan_concurrency: 4`" in line for line in lines), (
        got.out
    )
    assert any(line.startswith("checks at effort on: ") for line in lines), got.out
    assert [
        ln.split(":")[0] for ln in lines if not ln.startswith(("PROBLEM", "checks at effort"))
    ] == list(ALL_KEYS)
    # No file at all: every value is the fail-safe level's and nothing is written.
    (wl.proj / PQ.QUEUE_REL).unlink()
    bare = wl.cli("--queue-set", wlfix.ME)
    assert bare.rc == 0
    assert "cadence: on (effort on)" in bare.out
    assert "PROBLEM" not in bare.out
    assert not (wl.proj / PQ.QUEUE_REL).exists()


# ---- the RQ-SETTINGS finding ---------------------------------------------------------------------


def gate_output(tmp_path, queue_text: str) -> str:
    root = tmp_path / "gateroot"
    (root / "agent" / "plans").mkdir(parents=True)
    (root / ".claude").symlink_to(REPO / ".claude")
    (root / ".ci").symlink_to(REPO / ".ci")
    (root / PQ.QUEUE_REL).write_text(queue_text, encoding="utf-8")
    env = dict(os.environ, PLAN_RECORD_ROOT=str(root), PLAN_RECORD_MIN_PLANS="0")
    got = subprocess.run(
        [sys.executable, str(REPO / ".ci/scripts/quality/check_plan_record.py")],
        capture_output=True,
        text=True,
        env=env,
        check=False,
        timeout=300,
    )
    return got.stdout + got.stderr


def test_rq_settings_is_a_finding_for_a_malformed_block_and_silent_for_a_good_one(tmp_path):
    good = "# Plan queue\n\n" + block("effort: off").split("# Plan queue\n\n", 1)[1]
    finding = (
        "RQ-SETTINGS: agent/plans/QUEUE.md"  # the selftest's own PASS lines say RQ-SETTINGS too
    )
    assert finding not in gate_output(tmp_path / "ok", good)
    bad = gate_output(tmp_path / "bad", good.replace("effort: off", "effort: off\nturbo: on"))
    assert (
        finding + ": 'turbo' is not a setting (%s); delete the line `turbo: on`" % ONLY_ONES in bad
    ), bad[-600:]


# ---- the in-flight block (operator order 2026-10-06) ---------------------------------------------
# The render is driven from planted `InFlight` values, one per loop shape; the stop-hook suite (test_wl_pr_scope_stop.py) drives the same block through the real Stop hook. Every case reads the mode line back with `inflight_mode`, and the planted wrong-mode render shows that reading fails on a block that lies about a switch.

P = wlfix.import_wl("wl_prscope")
OWN = "agent/plans/PLAN-own.md"


def inflight(**kw):
    base = {
        "settings": PQ.Settings(),
        "kind": P.LIVE,
        "branch": "1006-2",
        "session": "d778be9d",
        "writers": (),
    }
    base.update(kw)
    return PQ.InFlight(**base)


def as_dict(settings) -> dict[str, str]:
    out = {}
    for key in ALL_KEYS:
        value = getattr(settings, key)
        out[key] = ("on" if value else "off") if isinstance(value, bool) else str(value)
    return out


def rendered(inf) -> str:
    """The block as it lands in a queue file."""
    return PQ.with_inflight(block("effort: on"), PQ.render_inflight(inf))


def assert_mode_matches(text: str, settings) -> None:
    got = PQ.inflight_mode(text)
    assert got == as_dict(settings), "the in-flight mode line %r disagrees with the settings %r" % (
        got,
        as_dict(settings),
    )


def test_inflight_names_the_level_its_switches_and_the_live_writers_with_no_limit():
    settings = PQ.settings(block("effort: off"))[0]
    inf = inflight(
        settings=settings,
        pr=612,
        plans=(PQ.PlanLine(OWN, "the PR body's `Plan:` line", 2, 5),),
        writers=("a1e6524bd31efbbcd",),
        next_plan="agent/plans/PLAN-three.md",
        next_why="Promoted entry 3",
    )
    text = rendered(inf)
    assert_mode_matches(text, settings)
    body = PQ.inflight_text(text)
    assert (
        "- Mode: effort off; vm_legs github; judge off; cadence on; agent_hint off; agent_pushback off."
        in body
    )
    assert "- Writers: 1 live (session d778be9d): worker:a1e6524bd31efbbcd." in body


def test_inflight_carries_no_phase_line():
    """The phase verb is gone (agent/plans/PLAN-simple-two-tree-loop.md B10), so the block names no wind-down."""
    text = rendered(inflight(pr=612))
    assert "- Phase:" not in text
    assert "- Branch: 1006-2, PR #612 open." in text


def test_inflight_no_pr_names_the_queue_head_the_first_push_binds():
    text = rendered(
        inflight(
            kind=P.NO_PR,
            queue_head="agent/plans/PLAN-ci-consolidation.md",
            next_plan="agent/plans/PLAN-ci-consolidation.md",
            next_why="Promoted entry 1 (solo)",
            next_when="starts when this branch's PR binds it on its first push",
        )
    )
    body = PQ.inflight_text(text)
    assert "- Branch: 1006-2, no PR yet." in body
    assert (
        "writes the queue head, agent/plans/PLAN-ci-consolidation.md, as its `Plan:` line" in body
    )
    assert (
        "- Next plan: agent/plans/PLAN-ci-consolidation.md, Promoted entry 1 (solo); starts when"
        in body
    )


def test_inflight_a_pr_with_a_plan_line_lists_its_plans_and_their_sources():
    text = rendered(
        inflight(
            pr=543,
            plans=(
                PQ.PlanLine(
                    "agent/plans/PLAN-pre.md",
                    "a prerequisite pulled in (an unfinished `Depends-On:` of the set)",
                    1,
                    2,
                ),
                PQ.PlanLine(OWN, "the PR body's `Plan:` line", 1, 2),
                PQ.PlanLine(
                    "agent/plans/PLAN-or.md",
                    "a Promoted plan with an open box, worked beside the PR's plans",
                    0,
                    -1,
                ),
            ),
        )
    )
    body = PQ.inflight_text(text)
    assert "- Branch: 1006-2, PR #543 open." in body
    assert "- Live plans (3):" in body
    assert "  - agent/plans/PLAN-own.md -- 1 of 2 boxes ticked, the PR body's `Plan:` line" in body
    assert "  - agent/plans/PLAN-pre.md -- 1 of 2 boxes ticked, a prerequisite pulled in" in body
    assert (
        "  - agent/plans/PLAN-or.md -- unreadable, a Promoted plan with an open box, worked beside the PR's plans"
        in body
    )
    assert "- Work outside the live plans: none." in body


def test_inflight_a_branch_with_only_planless_epics_names_them_and_no_plan():
    text = rendered(
        inflight(
            kind=P.NO_PR,
            epics=(PQ.EpicLine("97672f9f", "Operator 2026-10-06 follow-ups", "", 29, 0),),
            leases=(("f28caf3f", "a1e6524bd31efbbcd", "d778be9d"),),
        )
    )
    body = PQ.inflight_text(text)
    assert "- Live plans: none." in body
    assert (
        "  - epic 97672f9f, no plan, 29 commit(s) on the branch, 0 open item(s): Operator 2026-10-06 follow-ups"
        in body
    )
    assert "- Leased items: 1: #f28caf3f (worker:a1e6524bd31efbbcd, d778be9d)." in body
    assert "- Next plan: none" in body


def test_inflight_planted_wrong_mode_render_fails_the_mode_check():
    """CONTROL: a block that shows another level than the one in force, or drops the mode line, must fail the reading every case above relies on."""
    settings = PQ.settings(block("effort: off"))[0]
    good = rendered(inflight(settings=settings))
    assert_mode_matches(good, settings)
    planted = good.replace("effort off;", "effort on;")
    assert planted != good
    with pytest.raises(AssertionError, match="disagrees with the settings"):
        assert_mode_matches(planted, settings)
    with pytest.raises(AssertionError, match="disagrees with the settings"):
        assert_mode_matches(good.replace(PQ.MODE_LABEL, "- Mood: "), settings)


def test_inflight_block_sits_between_settings_and_promoted_and_keeps_every_other_byte():
    text = block("effort: off")
    once = PQ.with_inflight(text, "- one\n")
    assert once.index("## Settings") < once.index(PQ.INFLIGHT_HEADING) < once.index("## Promoted")
    assert (
        once.replace(once[once.index(PQ.INFLIGHT_HEADING) : once.index("## Promoted")], "") == text
    )
    twice = PQ.with_inflight(once, "- two\n")
    assert twice == once.replace("- one\n", "- two\n")
    assert PQ.entries(twice) == PQ.entries(text)
    assert PQ.settings(twice) == PQ.settings(text)


def test_inflight_block_is_never_compared_by_the_queue_gate(tmp_path):
    """RQ compares only the generated block: an in-flight block of any content is no finding, and `--update` leaves its bytes alone. CONTROL: a stale generated block in the same file still is one."""
    root = tmp_path / "root"
    (root / "agent" / "plans").mkdir(parents=True)
    plan = root / "agent" / "plans" / "PLAN-q.md"
    plan.write_text(
        "# PLAN: q\n\nStatus: approved\n\n## Tasks\n\n- [ ] T1 open\n", encoding="utf-8"
    )
    path = root / PQ.QUEUE_REL
    path.write_text(PQ.SKELETON, encoding="utf-8")
    assert PQ.problems(root, update=True) == []
    fresh = path.read_text(encoding="utf-8")
    for body in ("- Mode: effort off.\n", "- anything at all, 1. agent/plans/PLAN-x.md\n"):
        planted = PQ.with_inflight(fresh, body)
        path.write_text(planted, encoding="utf-8")
        assert PQ.problems(root) == [], body
        assert PQ.problems(root, update=True) == []
        assert path.read_text(encoding="utf-8") == planted
    stale = planted.replace("agent/plans/PLAN-q.md --", "agent/plans/PLAN-zz.md --")
    path.write_text(stale, encoding="utf-8")
    assert PQ.problems(root) != []


def test_queue_set_refreshes_the_inflight_block(wl):
    wl.git("init", "-q")  # the off marker needs a real repository
    path = wl.proj / PQ.QUEUE_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(block("effort: on"), encoding="utf-8")
    got = wl.cli("--queue-set", wlfix.ME, "effort=off", "--", "pause: a restart")
    assert got.rc == 0, got.err
    text = path.read_text(encoding="utf-8")
    assert PQ.inflight_text(text) is not None, text
    assert_mode_matches(text, PQ.settings(text)[0])
    assert PQ.inflight_mode(text)["effort"] == "off"
    assert wl.cli("--queue-set", wlfix.ME, "effort=on").rc == 0
    assert PQ.inflight_mode(path.read_text(encoding="utf-8"))["effort"] == "on"


# ---- the levels (operator rulings ASKED:2026-12-04, item #57610e77, and ASKED:2026-12-22T09:54Z): `on`, `proof` and `off`; `quiet`, `smart`, `high` and `low` are retired ----


def test_the_levels_are_off_proof_and_on_and_the_writer_refuses_a_retired_one():
    assert E.LEVELS == ("off", "proof", "on")
    assert E.FAILSAFE == "on"
    for retired in E.RETIRED:
        with pytest.raises(ValueError, match=r"expected off\|proof\|on, got .%s." % retired):
            PQ.set_settings(block("effort: on"), {"effort": retired})
    # CONTROL: the writer takes each of the three.
    for level in E.LEVELS:
        assert (
            PQ.settings(PQ.set_settings(block("effort: on"), {"effort": level}))[0].effort == level
        )


@pytest.mark.parametrize("retired", ["smart", "high", "low", "quiet"])
def test_a_stored_retired_level_is_refused_by_a_message_naming_on_and_off(retired):
    """The dial has no alias for the old names: a stored one is a settings problem naming `off|proof|on`, and the hook falls back to `on`, every check."""
    got, problems = PQ.settings(block("effort: %s -- an old reason" % retired))
    assert problems == ["%s: effort: expected off|proof|on, got %r" % (PQ.QUEUE_REL, retired)]
    assert got.effort == "on"
    # CONTROL: the same line with a current level has no problem.
    assert PQ.settings(block("effort: on -- an old reason"))[1] == []


def test_a_retired_level_under_a_pause_note_is_refused_and_does_not_pause():
    """`quiet` under a `pause:` note was a pause once; it is a refused word now, so the hook is `on` and not paused."""
    got, problems = PQ.settings(block("effort: quiet -- pause: operator restart"))
    assert problems == ["%s: effort: expected off|proof|on, got 'quiet'" % PQ.QUEUE_REL]
    assert got.effort == "on"
    assert not E.paused(got.effort, got.notes.get("effort"))
    # CONTROLS: the current `off` under the same note is a pause, and a word the dial never had is refused too.
    got, problems = PQ.settings(block("effort: off -- pause: operator restart"))
    assert (got.effort, problems) == ("off", [])
    assert E.paused(got.effort, got.notes.get("effort"))
    got, problems = PQ.settings(block("effort: ultra"))
    assert got.effort == "on"
    assert problems == ["%s: effort: expected off|proof|on, got 'ultra'" % PQ.QUEUE_REL]


def test_the_shipped_table_names_the_two_levels_and_four_row_values():
    """Every key of the shipped table resolves at each level to block, advise or off (advise only at `on`), and no row, bundle or tuned `from` entry names a level of the retired dial."""
    table = E.load(REPO / E.TABLE_REL)[0]
    assert table is not None
    assert tuple(table["levels"]) == E.LEVELS
    assert set(table["bundles"]) == set(E.LEVELS)
    marks = []
    for key, entry in table["checks"].items():
        assert set(entry) == {"block"}, key
        marks.append(entry["block"])
        for level in E.LEVELS:
            assert E.verdict(key, level, table) in (E.BLOCK, E.ADVISE, E.OFF), (key, level)
        assert E.verdict(key, "off", table) != E.ADVISE, key
    assert len(marks) > 100, "the scan read the table's rows"
    assert set(marks) <= set(E.MARKS)
    assert not [w for w in E.RETIRED if '"%s"' % w in (REPO / E.TABLE_REL).read_text("utf-8")]
    # CONTROL: a row still carrying a threshold of the retired dial is named by the table rule.
    planted = {
        **table,
        "checks": {**table["checks"], "open-items": {"block": "smart", "advise": "quiet"}},
    }
    blocking, advisory = E.produced_keys()
    assert E.table_problems(table, blocking, advisory) == []
    assert 'checks: open-items: expected {"block": "on|advise|none"}' in "\n".join(
        E.table_problems(planted, blocking, advisory)
    )


def test_an_operational_reason_line_adds_no_plan_source():
    """Merge groups R7: the `Operational-Reason:` line is retired, so a second `Plan:` entry is labelled by the `Plan:` line whatever else the body says."""
    loop = types.SimpleNamespace(prereqs=(), kind=P.LIVE)
    two = "Plan: agent/plans/PLAN-a.md, agent/plans/PLAN-b.md"
    for body in (two, two + "\nOperational-Reason: one PR"):
        assert PQ._plan_source("agent/plans/PLAN-b.md", loop, body) == "the PR body's `Plan:` line"
        assert PQ._plan_source("agent/plans/PLAN-a.md", loop, body) == "the PR body's `Plan:` line"
    # Control: a prerequisite is still named as one.
    pre = types.SimpleNamespace(prereqs=("agent/plans/PLAN-p.md",), kind=P.LIVE)
    assert "prerequisite" in PQ._plan_source("agent/plans/PLAN-p.md", pre, two)
