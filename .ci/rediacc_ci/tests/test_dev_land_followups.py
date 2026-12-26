"""The landing follow-ups (`rediacc_ci.dev.land_followups`) on a fixture repo.

The oracle `unticked` reads the fixture plan; the planted miss stubs step 2 out and the oracle must see the box still open.
"""

from __future__ import annotations

import subprocess
import sys
from typing import Any, cast

import pytest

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
    lines: list[Any] = []
    kw.setdefault("generate_fn", noop_gen)
    head = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=str(root), capture_output=True, text=True, check=True
    ).stdout.strip()
    steps = lf.run(root, "abcdef012345", [head], [], emit=lines.append, **kw)
    return steps, lines


def test_tick_step_closes_the_box_and_generate_commits(tmp_path):
    root = fixture(tmp_path)
    steps, lines = drive(root, tick_fn=real_tick)
    assert unticked(root) == []
    assert "step followup tick-proven rc=0" in lines
    assert "step followup generate rc=0" in lines
    assert lf.report(steps, lines.append) == 0
    assert not lf._dirty(root, ())


def test_planted_miss_with_tick_stubbed_out_leaves_the_box_open(tmp_path):
    root = fixture(tmp_path)
    drive(root, tick_fn=stub_tick)
    # the oracle still sees the box open: the miss is caught, and without the real step it stays
    assert unticked(root) == ["- [ ] box one"]
    # the control: the real tick closes the same box
    drive(root, tick_fn=real_tick)
    assert unticked(root) == []


def test_refused_step_shows_rc1_and_owed(tmp_path):
    root = fixture(tmp_path)
    steps, lines = drive(root, tick_fn=refused_tick)
    assert any(line.startswith("step followup tick-proven rc=1") for line in lines)
    out: list[Any] = []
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


def test_generate_that_moves_an_already_dirty_output_is_committed(tmp_path):
    root = fixture(tmp_path)
    (root / "agent" / "INDEX.md").write_text("dirty before the landing\n")
    rc, detail = lf.second_generate(root, noop_gen, ("agent/INDEX.md",))
    assert rc == 0, detail
    assert detail != "nothing moved"
    assert not lf._dirty(root, ("agent/INDEX.md",))


def test_generate_that_rewrites_a_doc_registry_file_commits_it_and_spares_a_predirty_path(tmp_path):
    """The whole gen-docs run is followed: any file it rewrites is committed, a path dirty before and unchanged is not."""
    root = fixture(tmp_path)
    (root / "scripts" / "data").mkdir(parents=True)
    (root / "scripts" / "data" / "doc-registry.md").write_text("old\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "registry")
    (root / "agent" / "INDEX.md").write_text("someone else's edit\n")

    def gen(r):
        (r / "scripts" / "data" / "doc-registry.md").write_text("new\n")
        return 0, ""

    rc, detail = lf.second_generate(root, gen)
    assert rc == 0, detail
    assert lf._dirty(root, ()) == ["agent/INDEX.md"]
    shown = subprocess.run(
        ["git", "show", "--name-only", "--format=", "HEAD"],
        cwd=str(root),
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    assert shown == ["scripts/data/doc-registry.md"]


def test_generate_that_rewrites_nothing_makes_no_commit_even_with_dirty_paths(tmp_path):
    root = fixture(tmp_path)
    (root / "agent" / "INDEX.md").write_text("dirty\n")
    head = subprocess.run(
        ["git", "rev-parse", "HEAD"], check=False, cwd=str(root), capture_output=True, text=True
    ).stdout
    assert lf.second_generate(root, lambda _r: (0, "")) == (0, "nothing moved")
    assert (
        head
        == subprocess.run(
            ["git", "rev-parse", "HEAD"], check=False, cwd=str(root), capture_output=True, text=True
        ).stdout
    )


def test_generate_that_changes_nothing_reports_nothing_moved(tmp_path):
    root = fixture(tmp_path)
    (root / "agent" / "INDEX.md").write_text("dirty\n")
    rc, detail = lf.second_generate(root, lambda _r: (0, ""), ("agent/INDEX.md",))
    assert (rc, detail) == (0, "nothing moved")


def test_generate_that_moves_a_file_in_an_untracked_directory_is_committed(tmp_path):
    """An untracked output directory is snapshot file by file, so a change inside it shows (review 118d10f5.1)."""
    root = fixture(tmp_path)
    out = root / "agent" / "gen"
    out.mkdir()
    (out / "a.txt").write_text("one\n")

    def gen(r):
        (r / "agent" / "gen" / "a.txt").write_text("two\n")
        return 0, ""

    rc, detail = lf.second_generate(root, gen, ("agent/gen",))
    assert rc == 0, detail
    assert detail != "nothing moved"
    assert not lf._dirty(root, ("agent/gen",))


def test_snapshot_records_none_only_for_a_missing_file_and_refuses_an_unreadable_one(
    tmp_path, monkeypatch
):
    """None means the dirty path is gone; an unreadable dirty file is an error, not a deletion (review 118d10f5.1)."""
    root = fixture(tmp_path)
    (root / "agent" / "INDEX.md").unlink()
    assert lf._snapshot(root, ("agent/INDEX.md",)) == {"agent/INDEX.md": None}
    (root / "agent" / "INDEX.md").write_text("dirty\n")

    def denied(_self):
        raise PermissionError("denied")

    monkeypatch.setattr(lf.pathlib.Path, "read_bytes", denied)
    with pytest.raises(RuntimeError, match=r"agent/INDEX\.md"):
        lf._snapshot(root, ("agent/INDEX.md",))


def test_git_status_failure_is_red_not_nothing_moved(tmp_path):
    not_a_repo = tmp_path / "plain"
    not_a_repo.mkdir()
    steps = lf.run(
        not_a_repo,
        "abcdef012345",
        [],
        [],
        tick_fn=stub_tick,
        generate_fn=lambda _r: (0, ""),
        emit=lambda _l: None,
    )
    gen = next(s for s in steps if s.name == "followup generate")
    assert gen.rc == 1


def fake_stop_tree(tmp_path, files):
    root = tmp_path / "tree"
    stop = root / ".claude" / "hooks" / "stop"
    stop.mkdir(parents=True)
    for name, body in files.items():
        (stop / name).write_text(body)
    return root


def test_stop_module_restores_sys_path(tmp_path):
    root = fake_stop_tree(tmp_path, {"wl_fakemod_a.py": "X = 1\n"})
    before = list(sys.path)
    try:
        assert lf._stop_module(root, "wl_fakemod_a").X == 1
    finally:
        sys.modules.pop("wl_fakemod_a", None)
    assert sys.path == before


def test_default_tick_wires_tick_proven(tmp_path):
    body = (
        "import types\n"
        "def tick_proven(root, me, write, accepts):\n"
        "    assert write is True and accepts == ['a']\n"
        "    return types.SimpleNamespace(commit_error=CE, tickable=[1, 2])\n"
    )
    root = fake_stop_tree(tmp_path, {"wl_tickproven.py": "CE = ''\n" + body})
    saved = sys.modules.pop("wl_tickproven", None)
    try:
        assert lf.default_tick(root, "me", ["a"]) == (0, "2 ticked")
        cast("Any", sys.modules["wl_tickproven"]).CE = "boom"
        assert lf.default_tick(root, "me", ["a"]) == (1, "boom")
    finally:
        sys.modules.pop("wl_tickproven", None)
        if saved is not None:
            sys.modules["wl_tickproven"] = saved


def test_default_add_and_investigate_drive_worklist(tmp_path):
    worklist = (
        "import sys\n"
        "open(sys.argv[0] + '.log', 'a').write(' '.join(sys.argv[1:]) + '\\n')\n"
        "sys.exit(3 if 'FAIL' in sys.argv else 0)\n"
    )
    audit = (
        "def uninvestigated_cached(root, me):\n"
        "    return [('k1', 'l', 'worklist.py --box-judge me agent/plans/PLAN-x.md abcd1234 --write')]\n"
    )
    root = fake_stop_tree(tmp_path, {"worklist.py": worklist, "wl_boxaudit.py": audit})
    log = root / ".claude" / "hooks" / "stop" / "worklist.py.log"
    saved = sys.modules.pop("wl_boxaudit", None)
    try:
        assert lf.default_add(root, "me", "hello") == (0, "")
        assert lf.default_add(root, "me", "FAIL")[0] == 3
        assert lf.default_investigate(root, "me", ["deadbeefcafe0123"]) == (0, "")
    finally:
        sys.modules.pop("wl_boxaudit", None)
        if saved is not None:
            sys.modules["wl_boxaudit"] = saved
    text = log.read_text()
    assert "--add me hello" in text
    assert "--box-judge me agent/plans/PLAN-x.md abcd1234 --write" in text
    assert "not read" not in text, "the landing writes no unread investigation row"


def test_default_generate_runs_the_gen_command(tmp_path, monkeypatch):
    monkeypatch.setattr(lf, "GEN_CMD", (sys.executable, "-c", "import sys; sys.exit(0)"))
    assert lf.default_generate(tmp_path) == (0, "")
    monkeypatch.setattr(
        lf, "GEN_CMD", (sys.executable, "-c", "import sys; sys.stderr.write('bad'); sys.exit(2)")
    )
    assert lf.default_generate(tmp_path) == (2, "bad")


def _committed(root):
    return subprocess.run(
        ["git", "show", "--name-only", "--format=", "HEAD"],
        cwd=str(root),
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()


def _nested_repo(root, rel):
    """An untracked nested git repository (its own `.git`) at `rel` holding one committed file."""
    nested = root / rel
    nested.mkdir(parents=True)
    git(nested, "init", "-q")
    for key, value in (("user.email", "t@t"), ("user.name", "t")):
        git(nested, "config", key, value)
    (nested / "f.txt").write_text("one\n")
    git(nested, "add", "-A")
    git(nested, "commit", "-qm", "n")
    return nested


def test_a_change_inside_an_untracked_nested_repo_shows(tmp_path):
    """status collapses a nested repo to `dir/`; its inner changes still move the snapshot (review f66f2736.1)."""
    root = fixture(tmp_path)
    nested = _nested_repo(root, "agent/nested")
    (nested / "f.txt").write_text("dirty\n")
    before = lf._snapshot(root, ())
    assert "agent/nested/" in before
    (nested / "f.txt").write_text("dirtier\n")
    assert lf._snapshot(root, ()) != before


def test_an_untracked_file_inside_a_nested_repo_shows(tmp_path):
    root = fixture(tmp_path)
    nested = _nested_repo(root, "agent/nested")
    (nested / "new.txt").write_text("a\n")
    before = lf._snapshot(root, ())
    (nested / "new.txt").write_text("b\n")
    assert lf._snapshot(root, ()) != before


def test_an_unchanged_nested_repo_snapshots_the_same(tmp_path):
    """Silent control: nothing changed inside the repository, so the snapshot is equal."""
    root = fixture(tmp_path)
    nested = _nested_repo(root, "agent/nested")
    (nested / "f.txt").write_text("dirty\n")
    assert lf._snapshot(root, ()) == lf._snapshot(root, ())


def test_a_second_change_to_a_dirty_submodule_shows(tmp_path):
    """A submodule whose HEAD stays put and whose worktree changes again still moves the snapshot (review f66f2736.2)."""
    root = fixture(tmp_path)
    source = _nested_repo(tmp_path, "source")
    subprocess.run(
        ["git", "-c", "protocol.file.allow=always", "submodule", "add", str(source), "sub"],
        cwd=str(root),
        check=True,
        capture_output=True,
    )
    git(root, "commit", "-qm", "sub")
    (root / "sub" / "f.txt").write_text("first\n")
    before = lf._snapshot(root, ())
    assert "sub" in before
    (root / "sub" / "f.txt").write_text("second\n")
    assert lf._snapshot(root, ()) != before


def test_a_nested_repo_that_cannot_report_status_is_named(tmp_path):
    """A directory that git cannot read as a repository raises with the path, never an empty state."""
    root = fixture(tmp_path)
    nested = _nested_repo(root, "agent/nested")
    (nested / "f.txt").write_text("dirty\n")
    (nested / ".git" / "HEAD").write_text("garbage\n")
    with pytest.raises(RuntimeError, match=r"agent/nested"):
        lf._repo_state(root, "agent/nested")


def test_live_stores_are_neither_snapshotted_nor_committed(tmp_path):
    """With no named paths, a dirty file under a live store is outside the follow-up (review 896270c1.2)."""
    root = fixture(tmp_path)
    for store in ("ledgers", "worklist", "reviews", "reggate"):
        (root / "agent" / store).mkdir()
        (root / "agent" / store / "x.jsonl").write_text("row\n")
    (root / ".claude").mkdir()
    (root / ".claude" / "settings.local.json").write_text("{}\n")
    assert lf._dirty(root, ()) == []

    def gen(r):
        (r / "agent" / "INDEX.md").write_text("regenerated\n")
        for store in ("ledgers", "worklist", "reviews", "reggate"):
            (r / "agent" / store / "x.jsonl").write_text("moved\n")
        (r / ".claude" / "settings.local.json").write_text('{"a": 1}\n')
        return 0, ""

    rc, detail = lf.second_generate(root, gen)
    assert rc == 0, detail
    assert _committed(root) == ["agent/INDEX.md"]


def test_live_store_exclusion_does_not_hide_a_neighbouring_output(tmp_path):
    """Silent control: `agent/ledgers-notes.md` shares a prefix text but is not under the store directory."""
    root = fixture(tmp_path)

    def gen(r):
        (r / "agent" / "ledgers-notes.md").write_text("x\n")
        return 0, ""

    rc, detail = lf.second_generate(root, gen)
    assert rc == 0, detail
    assert _committed(root) == ["agent/ledgers-notes.md"]


def test_a_foreign_dirty_path_the_generator_moves_is_left_uncommitted_and_named(tmp_path):
    """Without named paths a path dirty before the run is not swept into the commit (review 896270c1.1)."""
    root = fixture(tmp_path)
    (root / "scripts" / "data").mkdir(parents=True)
    (root / "scripts" / "data" / "doc-registry.md").write_text("old\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "registry")
    (root / "agent" / "INDEX.md").write_text("someone else's edit\n")

    def gen(r):
        (r / "agent" / "INDEX.md").write_text("someone else's edit, regenerated\n")
        (r / "scripts" / "data" / "doc-registry.md").write_text("new\n")
        return 0, ""

    notes: list[Any] = []
    rc, detail = lf.second_generate(root, gen, emit=notes.append)
    assert rc == 0, detail
    assert _committed(root) == ["scripts/data/doc-registry.md"]
    assert lf._dirty(root, ()) == ["agent/INDEX.md"]
    assert len(notes) == 1
    assert "agent/INDEX.md" in notes[0]


def test_only_foreign_paths_moved_commits_nothing_and_says_so(tmp_path):
    root = fixture(tmp_path)
    (root / "agent" / "INDEX.md").write_text("foreign\n")
    head = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=str(root), capture_output=True, text=True, check=True
    ).stdout

    def gen(r):
        (r / "agent" / "INDEX.md").write_text("foreign, regenerated\n")
        return 0, ""

    notes: list[Any] = []
    rc, detail = lf.second_generate(root, gen, emit=notes.append)
    assert rc == 0
    assert "none committed" in detail
    assert notes
    assert (
        head
        == subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=str(root), capture_output=True, text=True, check=True
        ).stdout
    )


def test_named_paths_keep_committing_an_already_dirty_moved_output(tmp_path):
    """Silent control: the caller named the path, so the dirty-before path is committed and no note is printed."""
    root = fixture(tmp_path)
    (root / "agent" / "INDEX.md").write_text("dirty before\n")
    notes: list[Any] = []
    rc, detail = lf.second_generate(root, noop_gen, ("agent/INDEX.md",), emit=notes.append)
    assert rc == 0, detail
    assert _committed(root) == ["agent/INDEX.md"]
    assert not notes


def test_generate_commit_carries_the_landed_commits_pr_task_trailers(tmp_path):
    """#5d54ac6d: the follow-up regenerate commit names the epics of the commits it follows, so check:ci-pr-task-trailers finds it."""
    root = fixture(tmp_path)
    (root / "f.txt").write_text("x\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "feat: x\n\nPR-TASK: abc123")
    landed = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=str(root), capture_output=True, text=True, check=True
    ).stdout.strip()
    (root / "scripts" / "data").mkdir(parents=True)
    (root / "scripts" / "data" / "doc-registry.md").write_text("old\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "registry\n\nPR-TASK: abc123")

    def gen(r):
        (r / "scripts" / "data" / "doc-registry.md").write_text("new\n")
        return 0, ""

    rc, detail = lf.second_generate(root, gen, trailers=lf.landed_trailers(root, [landed]))
    assert rc == 0, detail
    body = subprocess.run(
        ["git", "log", "-1", "--format=%B"],
        cwd=str(root),
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    assert "PR-TASK: abc123" in body.splitlines()
    assert lf.landed_trailers(root, [landed, landed]) == ["PR-TASK: abc123"]


def test_landed_trailers_collects_plan_box_lines_once_each_in_order(tmp_path):
    """Review 0a7f8af8.2: `landed_trailers` reads `Plan-Box:` lines beside `PR-TASK:` ones, in the order the commits carry them, and keeps one copy of a line two commits share."""
    root = fixture(tmp_path)
    shas = []
    for name, body in (
        ("a.txt", "feat: a\n\nPR-TASK: abc123\nPlan-Box: PLAN-x.md#aaaa1111 clauses=all"),
        (
            "b.txt",
            "feat: b\n\nPR-TASK: abc123\nPlan-Box: PLAN-x.md#bbbb2222 clauses=all\nPlan-Box: PLAN-x.md#aaaa1111 clauses=all",
        ),
    ):
        (root / name).write_text("x\n")
        git(root, "add", "-A")
        git(root, "commit", "-qm", body)
        shas.append(
            subprocess.run(
                ["git", "rev-parse", "HEAD"],
                cwd=str(root),
                capture_output=True,
                text=True,
                check=True,
            ).stdout.strip()
        )
    assert lf.landed_trailers(root, shas) == [
        "PR-TASK: abc123",
        "Plan-Box: PLAN-x.md#aaaa1111 clauses=all",
        "Plan-Box: PLAN-x.md#bbbb2222 clauses=all",
    ]


def test_generate_commit_carries_the_plan_box_lines_passed_in(tmp_path):
    """Review e8f802b9.1: a Plan-Box line among the trailers rides the regenerate commit beside its one PR-TASK line."""
    root = fixture(tmp_path)
    (root / "scripts" / "data").mkdir(parents=True)
    (root / "scripts" / "data" / "doc-registry.md").write_text("old\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "registry")

    def gen(r):
        (r / "scripts" / "data" / "doc-registry.md").write_text("new\n")
        return 0, ""

    box = "Plan-Box: PLAN-x.md#abcd1234 clauses=all"
    rc, detail = lf.second_generate(root, gen, trailers=["PR-TASK: abc123", box, box])
    assert rc == 0, detail
    lines = subprocess.run(
        ["git", "log", "-1", "--format=%B"],
        cwd=str(root),
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    assert lines.count(box) == 1
    assert lines.count("PR-TASK: abc123") == 1


def test_landed_trailers_names_a_sha_git_log_cannot_read(tmp_path):
    """Review 8a758814.1: an unreadable landed sha is an error naming it, not a follow-up commit with no PR-TASK line."""
    root = fixture(tmp_path)
    with pytest.raises(RuntimeError, match="git log -1 " + "0" * 40 + " failed"):
        lf.landed_trailers(root, ["0" * 40])


def test_the_run_wires_the_landed_trailers_into_the_generate_commit(tmp_path, monkeypatch):
    """Review 8a758814.2: `run` passes `landed_trailers` of the landed shas to `second_generate`; a landed sha git cannot read is a red `followup generate` step naming it (control: a readable one is green)."""
    root = fixture(tmp_path)
    seen: dict[str, Any] = {}

    def fake_second(_root, _gen, **kwargs):
        seen.update(kwargs)
        return 0, ""

    monkeypatch.setattr(lf, "second_generate", fake_second)
    git(root, "commit", "-q", "--allow-empty", "-m", "feat: y\n\nPR-TASK: zzz9")
    head = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=str(root), capture_output=True, text=True, check=True
    ).stdout.strip()

    def go(shas):
        steps = lf.run(
            root, "abcdef012345", shas, [], tick_fn=lambda *_a: (0, ""), emit=lambda _l: None
        )
        return next(s for s in steps if s.name == "followup generate")

    ok = go([head])
    assert ok.rc == 0
    assert seen["trailers"] == ["PR-TASK: zzz9"]
    bad = go(["0" * 40])
    assert bad.rc == 1
    assert "git log -1" in bad.detail


def test_a_refused_regenerate_commit_leaves_nothing_staged(tmp_path):
    root = fixture(tmp_path)
    hook = root / ".git" / "hooks" / "pre-commit"
    hook.parent.mkdir(exist_ok=True)
    hook.write_text("#!/bin/sh\necho refused >&2\nexit 1\n")
    hook.chmod(0o755)
    rc, detail = lf.second_generate(root, noop_gen)
    assert rc != 0
    assert "refused" in detail
    done = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=str(root), check=False)
    assert done.returncode == 0, "git cherry-pick refuses a staged index"
    assert (root / "agent" / "INDEX.md").read_text() == "index2\n"


def test_a_submodules_landed_commit_is_read_in_the_submodule(tmp_path):
    """Batches 2858 to 2948: the generate step died on `git log -1 <submodule sha>` in the console."""
    root = fixture(tmp_path)
    sub = root / "private" / "account"
    sub.mkdir(parents=True)
    git(sub, "init", "-q")
    git(sub, "config", "user.email", "t@t")
    git(sub, "config", "user.name", "t")
    git(sub, "commit", "-q", "--allow-empty", "-m", "feat: x\n\nPR-TASK: ab12cd34")
    (root / ".gitmodules").write_text(
        '[submodule "private/account"]\n\tpath = private/account\n\turl = x\n'
    )
    sha = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=str(sub), capture_output=True, text=True, check=True
    ).stdout.strip()
    assert lf.landed_trailers(root, [sha]) == ["PR-TASK: ab12cd34"]
    with pytest.raises(RuntimeError, match="git log -1"):
        lf.landed_trailers(root, ["0" * 40])
