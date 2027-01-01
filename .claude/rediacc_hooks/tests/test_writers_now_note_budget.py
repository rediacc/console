"""The work budget of the writers-now note's cold path (2026-12-07).

`.claude/hooks/post-bash/writers_now_note.py` runs after every Bash call once its 60 s quiet stamp lapses, and the hook runner kills a member at 10 s ("HOOK MEMBER TIMED OUT after 10s, so it decided nothing"). Measured on the real tree that day, cold: 15.1 s, with `wl_boxready.ready_boxes` judged from scratch, the vm:check probe judged twice, the lease world read five times, the bindings three times, the Promoted counts and the review records parsed on every run. The budget below counts that work on a fixture, so it holds on a loaded host where a wall clock flaps: one cold note may do each reading at most once, and a second cold note on an unchanged tree may judge nothing again. The wall clock is asserted too, as a backstop well inside the runner's kill.

The counters sit on functions the note reached before the speed-up as well (`ready_boxes`, the proof module's `admit`, `wl_worktrees.stores`, `wl_boxaudit._bindings_key`, `wl_writersnow.runner_status`, `wl_planqueue.promoted_progress`, `wl_review.dir_records`), so the budget reads the same work on either side of the change.
"""

from __future__ import annotations

import importlib
import time

from rediacc_hooks import plan_gate, syspath
from rediacc_hooks.tests.test_wl_writersnow_speed import build_world, load_note, note_run

syspath.on_sys_path(plan_gate.STOP_DIR)
B = importlib.import_module("wl_boxready")
BA = importlib.import_module("wl_boxaudit")
PQ = importlib.import_module("wl_planqueue")
W = importlib.import_module("wl_worktrees")
WN = importlib.import_module("wl_writersnow")
WR = importlib.import_module("wl_review")

# Seconds one cold note may take on the fixture: half the hook runner's 10 s kill, so a regression is named here before it times out on the real tree.
NOTE_COLD_BUDGET_S = 5.0
# The fixture's two Owns lists that reach different VM sides: no side (a plan-wide box) and the renet side.
SIDE_SETS = 2


class Counts:
    """How often each counted function ran since the last `take`."""

    def __init__(self, monkeypatch, proof):
        self.n = {}
        self.proof = proof
        for name, owner, attr in (
            ("ready_boxes", B, "ready_boxes"),
            ("world", W, "stores"),
            ("bindings", BA, "_bindings_key"),
            ("runner_status", WN, "runner_status"),
            ("promoted_progress", PQ, "promoted_progress"),
            ("dir_records", WR, "dir_records"),
        ):
            self._wrap(monkeypatch, name, owner, attr)

    def _wrap(self, monkeypatch, name, owner, attr):
        real = getattr(owner, attr)

        def counted(*a, **kw):
            self.n[name] = self.n.get(name, 0) + 1
            return real(*a, **kw)

        monkeypatch.setattr(owner, attr, counted)

    def take(self):
        got = dict(self.n)
        got["admit"] = len(self.proof.admits)
        self.n.clear()
        self.proof.admits.clear()
        return got


def test_one_cold_note_reads_each_input_once_and_a_second_judges_nothing(tmp_path, monkeypatch):
    root, items, proof = build_world(tmp_path, monkeypatch)
    note = load_note()
    counts = Counts(monkeypatch, proof)
    t0 = time.monotonic()
    first = note_run(note, root, items, monkeypatch)
    first_s = time.monotonic() - t0
    cold = counts.take()
    t0 = time.monotonic()
    second = note_run(note, root, items, monkeypatch)
    second_s = time.monotonic() - t0
    warm = counts.take()
    # NOT BLIND: the note reached capacity and judged the queue, so the counts below measure real work.
    assert first.startswith("WRITERS-NOW "), first
    assert "round feedf00d" in first, "the note read the fixture, not the real tree"
    assert second == first
    assert cold.get("ready_boxes") == 1, cold
    assert cold.get("admit", 0) >= 1, cold
    budget = {
        "ready_boxes": 1,
        "admit": SIDE_SETS,
        "world": 1,
        "bindings": 1,
        "runner_status": 1,
        "promoted_progress": 1,
        "dir_records": 1,
    }
    over = {k: (cold.get(k, 0), cap) for k, cap in budget.items() if cold.get(k, 0) > cap}
    assert not over, "the first cold note read more than once: %s (got, budget)" % over
    unchanged = {"ready_boxes": 0, "admit": 0, "promoted_progress": 0, "dir_records": 0}
    again = {k: warm.get(k, 0) for k in unchanged if warm.get(k, 0) > 0}
    assert not again, "a cold note on an unchanged tree judged again: %s" % again
    assert first_s < NOTE_COLD_BUDGET_S, "the first cold note took %.2f s" % first_s
    assert second_s < NOTE_COLD_BUDGET_S, "the second cold note took %.2f s" % second_s


def test_control_a_moved_plan_is_judged_again(tmp_path, monkeypatch):
    """The second note judges nothing only because nothing moved: an edited plan sends it back to the queue, so the budget above is not met by a cache that never misses."""
    root, items, proof = build_world(tmp_path, monkeypatch)
    note = load_note()
    counts = Counts(monkeypatch, proof)
    note_run(note, root, items, monkeypatch)
    counts.take()
    plan = root / "agent" / "plans" / "PLAN-code.md"
    plan.write_text(
        plan.read_text(encoding="utf-8") + "- [ ] C9 [writer] one more\n", encoding="utf-8"
    )
    note_run(note, root, items, monkeypatch)
    moved = counts.take()
    assert moved.get("ready_boxes") == 1, moved
    assert moved.get("promoted_progress") == 1, moved
