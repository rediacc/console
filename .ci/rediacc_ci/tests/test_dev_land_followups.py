"""The landing follow-ups (`rediacc_ci.dev.land_followups`) on a fixture repo.

The oracle `unticked` reads the fixture plan; the planted miss stubs step 2 out and the oracle must see the box still open.
"""

from __future__ import annotations

import subprocess

from rediacc_ci.dev import land_followups as lf


def git(root, *args):
    subprocess.run(["git", *args], cwd=str(root), check=True, capture_output=True)


def fixture(tmp_path):
    root = tmp_path / "repo"
    (root / "agent" / "plans").mkdir(parents=True)
    git(root, "init", "-q")
    for key, value in (("user.email", "t@t"), ("user.name", "t")):
        git(root, "config", key, value)
    (root / "agent" / "plans" / "PLAN-x.md").write_text("- [ ] box one\n")
    (root / "agent" / "INDEX.md").write_text("index\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "base")
    return root


def unticked(root):
    text = (root / "agent" / "plans" / "PLAN-x.md").read_text()
    return [line for line in text.splitlines() if "[ ]" in line]


def real_tick(root, _me, _accepts):
    plan = root / "agent" / "plans" / "PLAN-x.md"
    plan.write_text(plan.read_text().replace("[ ]", "[x]"))
    git(root, "commit", "-qam", "tick", "--allow-empty")
    return 0, "1 ticked"


def stub_tick(_root, _me, _accepts):
    return 0, "stubbed"


def refused_tick(_root, _me, _accepts):
    return 1, "refused"


def boom_tick(_root, _me, _accepts):
    raise RuntimeError("x")


def noop_gen(root):
    (root / "agent" / "INDEX.md").write_text("index2\n")
    return 0, ""


def drive(root, **kw):
    lines = []
    kw.setdefault("generate_fn", noop_gen)
    steps = lf.run(root, "abcdef012345", ["deadbeef"], [], emit=lines.append, **kw)
    return steps, lines


def test_tick_step_closes_the_box_and_generate_commits(tmp_path):
    root = fixture(tmp_path)
    steps, lines = drive(root, tick_fn=real_tick)
    assert unticked(root) == []
    assert "step followup tick-proven rc=0" in lines
    assert "step followup generate rc=0" in lines
    assert lf.report(steps, lines.append) == 0
    assert not lf._dirty(root, lf.GEN_PATHS)


def test_planted_miss_with_tick_stubbed_out_goes_red(tmp_path):
    root = fixture(tmp_path)
    drive(root, tick_fn=stub_tick)
    # the oracle still sees the box open: the miss is caught, and without the real step it stays
    assert unticked(root) == ["- [ ] box one"]


def test_refused_step_shows_rc1_and_owed(tmp_path):
    root = fixture(tmp_path)
    steps, lines = drive(root, tick_fn=refused_tick)
    assert any(line.startswith("step followup tick-proven rc=1") for line in lines)
    out = []
    assert lf.report(steps, out.append) == 1
    assert out[0].startswith("owed: followup tick-proven")


def test_raising_step_is_red_not_a_crash(tmp_path):
    root = fixture(tmp_path)
    steps, _lines = drive(root, tick_fn=boom_tick)
    assert steps[0].rc == 1
    assert "RuntimeError" in steps[0].detail


def test_refused_marks_become_items_and_investigate_is_off_by_default(tmp_path):
    root = fixture(tmp_path)
    added, inv = [], []

    def add(_root, _me, text):
        added.append(text)
        return 0, ""

    def investigate(_root, _me, _shas):
        inv.append(1)
        return 0, ""

    drive(
        root,
        tick_fn=real_tick,
        refused_marks=["note: review-mark f1 abc refused"],
        add_fn=add,
        investigate_fn=investigate,
    )
    assert len(added) == 1
    assert "refused" in added[0]
    assert not inv
    drive(root, tick_fn=real_tick, investigate=True, investigate_fn=investigate)
    assert inv == [1]
