"""The Stop hook reads each source once per stop, and says by name what it did not finish (PR-TASK a43284ad).

Measured 2026-12-22 on the live store: one stop at effort `proof` took 100 to 214 s and one at `on` a median of 632 to 900 s, the harness timeout. The time went into reading the same thing again (the review ledger 29 times, the agents' metas 55 times, 2,419 git processes) and, at `on`, into every transcript any ticked item was ever leased to.

THE GAIN IS HELD BY COUNTS, never by wall time: processes started, files opened, readers called. Each count is taken over a world with several plans, repositories or ticks, so a reader that goes back to once per row fails here on any machine at any load.

And the time budget (wl_stopregistry THE TIME BUDGET): a check that runs out is named in the answer, a check the FLOOR needs that runs out blocks, and the set of droppable checks is derived from the source rather than trusted.
"""

from __future__ import annotations

import ast
import contextlib
import json
import os
import subprocess
import sys
import textwrap
import time
import types
from typing import Any, cast

import pytest

from rediacc_hooks.tests import wlfix

C = wlfix.import_wl("wl_core")
R = wlfix.import_wl("wl_stopregistry")
FLOOR = wlfix.import_wl("wl_floor")
WL_CHECKS = wlfix.STOP_DIR / "wl_checks.py"

PROBE = textwrap.dedent(
    """
    import json, os, runpy, sys
    hook, out = sys.argv[1], sys.argv[2]
    rows = []
    def audit(ev, args):
        if ev == "subprocess.Popen":
            argv = args[1] if isinstance(args[1], (list, tuple)) else [args[1]]
            rows.append(["proc", [str(a) for a in argv]])
        elif ev == "open" and isinstance(args[0], str) and not (isinstance(args[2], int) and args[2] & 3):
            rows.append(["open", args[0]])
    sys.addaudithook(audit)
    sys.argv = [hook]
    sys.path.insert(0, os.path.dirname(hook))
    try:
        runpy.run_path(hook, run_name="__main__")
    finally:
        with open(out, "w") as fh:
            json.dump(rows, fh)
    """
)


def _spy(calls, real):
    """`real`, recording each call's argument in `calls` (the tuple of them when there are several)."""

    def run(*args):
        calls.append(args[0] if len(args) == 1 else args)
        return real(*args)

    return run


@pytest.fixture(autouse=True)
def _no_git_env(monkeypatch):
    for key in [k for k in os.environ if k.startswith("GIT_")]:
        monkeypatch.delenv(key)
    monkeypatch.delenv("WORKLIST_READ_MEMO", raising=False)


def git(repo, *args):
    done = subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, text=True, check=False
    )
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


@pytest.fixture
def repo(tmp_path):
    top = tmp_path / "repo"
    top.mkdir()
    git(top, "init", "-q", "-b", "main")
    for key, value in (("user.email", "t@t"), ("user.name", "t")):
        git(top, "config", key, value)
    for n in range(3):
        (top / "f.txt").write_text("line %d\n" % n, encoding="utf-8")
        git(top, "add", "-A")
        git(top, "commit", "-qm", "chore: c%d" % n)
    return top


@pytest.fixture
def processes(monkeypatch):
    """Every argv this process starts."""
    seen: list[list[str]] = []
    real = subprocess.Popen.__init__

    def spy(self, args, *a, **kw):
        seen.append([str(x) for x in args] if isinstance(args, (list, tuple)) else [str(args)])
        return real(self, args, *a, **kw)

    monkeypatch.setattr(subprocess.Popen, "__init__", spy)
    return seen


# ---- one whole stop, counted ------------------------------------------------

PLANS = 12


def _world(fix: wlfix.Fixture) -> None:
    """A repository with PLANS promoted plans and as many open items."""
    fix.reg_repo()
    plans = fix.proj / "agent" / "plans"
    plans.mkdir(parents=True, exist_ok=True)
    for n in range(PLANS):
        (plans / ("PLAN-p%d.md" % n)).write_text(
            "# PLAN p%d\n\nStatus: in progress\nOwns: src/p%d/**\nConcurrency: parallel\n\n"
            "## Tasks\n\n- [ ] [writer] A%d. build the part number %d of the program\n"
            % (n, n, n, n),
            encoding="utf-8",
        )
    (plans / "QUEUE.md").write_text(
        "# Plan queue\n\n## Settings\n\n```stop-hook\neffort: on\n```\n\n## Promoted\n\n"
        + "".join("%d. agent/plans/PLAN-p%d.md\n" % (n + 1, n) for n in range(PLANS)),
        encoding="utf-8",
    )
    for n in range(PLANS):
        got = fix.cli("--add", wlfix.ME, "item %d of the counted world" % n)
        assert got.rc == 0, got.err[-800:]
    fix.git("add", "-A")
    fix.git("commit", "-qm", "chore: plans")
    fix.say("done\n\n## Remaining\n- the items")
    fix.brief_now()
    fix.hand_now()


def _counted(fix: wlfix.Fixture, tmp) -> tuple[list[list[str]], dict[str, int], str]:
    """(argvs, {file: times opened for reading}, stdout) of one stop."""
    probe, out = tmp / "probe.py", tmp / "rows.json"
    probe.write_text(PROBE, encoding="utf-8")
    done = subprocess.run(
        [sys.executable, str(probe), str(fix.hook), str(out)],
        input=fix.event(),
        capture_output=True,
        text=True,
        env=fix.stop_env(),
        check=False,
    )
    assert done.returncode == 0, done.stderr[-1500:]
    rows = json.loads(out.read_text(encoding="utf-8"))
    opens: dict[str, int] = {}
    for kind, what in rows:
        if kind == "open":
            opens[what] = opens.get(what, 0) + 1
    return [what for kind, what in rows if kind == "proc"], opens, done.stdout


def test_a_warm_stop_asks_no_question_twice(wl, tmp_path):
    """The whole hook: no git location question is asked twice, and the epics ledger is not read once per plan."""
    _world(wl)
    _counted(wl, tmp_path)
    procs, opens, out = _counted(wl, tmp_path)
    assert procs, "NOT BLIND: a stop starts at least the working-tree status"
    assert out.strip(), "the stop said nothing, so it did not reach its verdict"
    where = [tuple(a) for a in procs if "rev-parse" in a]
    twice = sorted({a for a in where if where.count(a) > 1})
    assert not twice, twice
    epics = {path: n for path, n in opens.items() if path.endswith("/epics.jsonl")}
    assert sum(epics.values()) < PLANS, epics


# ---- the readers, one by one ------------------------------------------------


def test_the_run_memo_reads_the_agents_metas_once(tmp_path, monkeypatch):
    roster = wlfix.import_wl("wl_roster")
    for n in range(5):
        (tmp_path / ("agent-a%d.meta.json" % n)).write_text('{"agentType": "x"}', encoding="utf-8")
    calls: list[Any] = []
    real = roster._load_metas
    monkeypatch.setattr(roster, "_load_metas", _spy(calls, real))
    with C.run_memo():
        first = roster.load_metas(tmp_path)
        assert len(first) == 5
        first["a0"]["type"] = "changed by a caller"
        assert roster.load_metas(tmp_path)["a0"]["type"] == "x", "callers share a row"
    assert len(calls) == 1
    roster.load_metas(tmp_path)
    roster.load_metas(tmp_path)
    assert len(calls) == 3, "CONTROL: outside a run every ask reads the directory"


def test_the_review_index_is_read_once_for_every_repository(repo, monkeypatch):
    review = wlfix.import_wl("wl_review")
    review.branch_dir(repo, "main").mkdir(parents=True)
    for n in range(4):
        sub = repo / "private" / ("s%d" % n)
        sub.mkdir(parents=True)
        git(sub, "init", "-q", "-b", "main")
    calls: list[Any] = []
    real = review.review_index
    monkeypatch.setattr(review, "review_index", _spy(calls, real))
    labels = ["console", *("private/s%d" % n for n in range(4))]
    review.branch_state(repo, "main", repos=labels)
    assert len(calls) == 1, calls


def test_a_review_ledger_is_parsed_once_per_file_state(tmp_path, monkeypatch):
    review = wlfix.import_wl("wl_review")
    path = tmp_path / "clean.jsonl"
    path.write_text("not json\n", encoding="utf-8")
    calls: list[Any] = []
    real = review.parse_ledger
    monkeypatch.setattr(review, "parse_ledger", _spy(calls, real))
    for _ in range(3):
        assert len(review.read_ledger(path)[1]) == 1
    assert len(calls) == 1
    path.write_text("not json\nnor this\n", encoding="utf-8")
    assert len(review.read_ledger(path)[1]) == 2, "CONTROL: a written ledger is read again"


def _record(review, sha, claim):
    finding = review.Finding(
        id="%s.1" % sha[:8], severity="high", file="a.py", line=3, anchor="in-diff", claim=claim
    )
    rec = review.Review(
        sha=sha,
        subject="fix: a thing",
        branch="main",
        parent="b" * 40,
        patch_id="c" * 40,
        reviewed_at="2026-12-22T10:00:00Z",
        model="m",
        cost={"usd": 0.1, "calls": 1, "seconds": 2.0},
        diff_bytes=10,
        diff_files=1,
        verdict="findings",
        findings=[finding],
    )
    rec.body_sig = review.body_sig(rec.findings)
    return review.render(rec)


def test_the_parsed_review_records_equal_the_files_and_follow_an_edit(repo, monkeypatch):
    review = wlfix.import_wl("wl_review")
    folder = review.branch_dir(repo, "main")
    paths = []
    for n in range(3):
        sha = ("%d" % (n + 1)) * 40
        paths.append(folder / (sha + ".md"))
        review.write_atomic(paths[-1], _record(review, sha, "claim %d" % n))
    review.write_atomic(folder / ("9" * 40 + ".md"), "garbled\n")
    calls: list[Any] = []
    real = review.read_review
    monkeypatch.setattr(review, "read_review", _spy(calls, real))
    cold, bad = review.dir_records(folder)
    assert len(calls) == 4
    assert (len(cold), len(bad)) == (3, 1)
    warm, bad_again = review.dir_records(folder)
    assert len(calls) == 5, "only the garbled record is parsed again"
    assert warm == cold == [(p, real(p)[0]) for p in paths]
    assert [str(e) for _p, e in bad] == [str(e) for _p, e in bad_again]
    review.write_atomic(paths[1], _record(review, "2" * 40, "another claim"))
    assert review.dir_records(folder)[0][1][1].findings[0].claim == "another claim"


def test_a_git_fact_is_asked_once_and_a_moving_question_every_time(repo, processes):
    worktrees = wlfix.import_wl("wl_worktrees")
    new, old = git(repo, "rev-parse", "HEAD"), git(repo, "rev-parse", "HEAD~1")
    asks = [
        lambda: worktrees._git(repo, "merge-base", "--is-ancestor", old, new),
        lambda: worktrees._git(repo, "merge-base", "--is-ancestor", new, old),
        lambda: worktrees._git(repo, "cherry", old, new),
        lambda: worktrees._patch_id(repo, new + "^", new),
    ]
    first = [ask() for ask in asks]
    assert first[0] == ""
    assert first[1] is None, "exit 1 is a definite no and reads as one"
    assert first[3], "a patch-id was computed"
    started = len(processes)
    assert [ask() for ask in asks] == first
    assert len(processes) == started, processes[started:]
    # CONTROL: a question a ref answers is asked again.
    worktrees._git(repo, "rev-parse", "--verify", "HEAD")
    worktrees._git(repo, "rev-parse", "--verify", "HEAD")
    assert len(processes) == started + 2


SHA = "a" * 40


@pytest.mark.parametrize(
    "args",
    [
        ("log", "--branches", SHA),
        ("log", "--since=2.days", SHA),
        ("log", "--format=%H"),
        ("log", "--not", SHA),
        ("log", "--format=%D", SHA),
        ("log", SHA, "--", "path"),
        ("diff", SHA),
        ("cherry", SHA),
        ("diff", "main", SHA),
        ("show", SHA[:12]),
        ("status",),
        ("rev-parse", SHA),
    ],
)
def test_a_call_that_reads_more_than_its_shas_is_no_fact(args):
    assert not C.git_fact(args)


def test_a_fact_is_dropped_when_the_configuration_it_read_changes(repo):
    args = ("show", "--format=", git(repo, "rev-parse", "HEAD"))
    C.fact_put(repo, args, 0, "kept")
    assert C.fact_get(repo, args) == (0, "kept")
    git(repo, "config", "diff.noprefix", "true")
    assert C.fact_get(repo, args) is None


def test_the_ticks_transcripts_are_read_only_for_the_ticks_asked_about():
    roster = wlfix.import_wl("wl_roster")
    read: list[Any] = []
    ticks = roster.TickPaths(
        {"t%d" % n: ["agent%d" % n] for n in range(50)},
        _spy(read, lambda workers: {"src/%s.py" % workers[0]}),
    )
    assert "t7" in ticks
    assert ticks["t7"] == frozenset({"src/agent7.py"})
    assert bool(ticks)
    assert read == [["agent7"]]
    assert "missing" not in ticks

    def broken(_workers):
        raise RuntimeError("unreadable")

    assert "t1" not in roster.TickPaths({"t1": ["a"]}, broken), "an unreadable tick is no member"


def test_a_commit_fix_set_reads_no_transcript(repo):
    reggate = wlfix.import_wl("wl_reggate")

    def never():
        raise AssertionError("the writers' transcripts were read for a commit's fix-set")

    files, provenance = reggate.fixset_files(repo, [git(repo, "rev-parse", "HEAD")], never)
    assert (files, provenance) == (["f.txt"], "diff-tree")


def test_the_checklist_searches_only_items_that_can_carry_a_token():
    checklist = wlfix.import_wl("wl_checklist")
    items = [{"id": str(n), "text": "plain item %d" % n} for n in range(100)]
    items += [
        {"id": "a", "text": "cl:demo/w1 the wave"},
        {"id": "b", "line": "- [ ] cl-owner:demo"},
    ]
    fold = types.SimpleNamespace(items=items)
    linked = checklist._LinkedItems(fold)
    assert [r["id"] for r in linked.items] == ["a", "b"]
    for token in ("cl:demo/w1", "cl:demo/w10", "cl-owner:demo", "cl:demo"):
        assert checklist._covering_items(linked, token) == checklist._covering_items(fold, token)


def test_the_overlap_pre_check_changes_no_answer(monkeypatch):
    planconc = wlfix.import_wl("wl_planconc")
    globs = [
        "a/b/c.py",
        "a/b/**",
        "a/*/c.py",
        "**/c.py",
        "a/b",
        "x/y.ts",
        "x/*.ts",
        "x/**/y.ts",
        "a/[bc]/c.py",
        "**",
        "a/**/d/e",
        "a/b/d/e",
        "*",
        "x/?.ts",
        "a/**/e/**",
        "b/**/e",
    ]
    fast = {(p, q): planconc._path_intersect(p, q) for p in globs for q in globs}
    monkeypatch.setattr(planconc, "_apart", lambda _p, _q: False)
    slow = {(p, q): planconc._path_intersect(p, q) for p in globs for q in globs}
    assert fast == slow
    assert None in fast.values()
    assert any(fast.values())


def test_the_box_class_key_ignores_the_block_every_stop_rewrites(tmp_path):
    survey, queue = wlfix.import_wl("wl_survey"), wlfix.import_wl("wl_planqueue")
    path = tmp_path / queue.QUEUE_REL
    path.parent.mkdir(parents=True)
    rels = ["agent/plans/PLAN-a.md"]
    base = "# Plan queue\n\n## Promoted\n\n1. agent/plans/PLAN-a.md\n"
    path.write_text(queue.with_inflight(base, "- one\n"), encoding="utf-8")
    first = survey._class_key(tmp_path, rels)
    path.write_text(queue.with_inflight(base, "- two\n"), encoding="utf-8")
    assert survey._class_key(tmp_path, rels) == first
    promoted = base + "2. agent/plans/PLAN-b.md\n"
    path.write_text(queue.with_inflight(promoted, "- two\n"), encoding="utf-8")
    assert survey._class_key(tmp_path, rels) != first, "CONTROL: a promotion"


# ---- the time budget --------------------------------------------------------


@pytest.fixture
def budget(monkeypatch):
    monkeypatch.setitem(R._BUDGET, "t0", time.monotonic())
    monkeypatch.setitem(R._BUDGET, "limit", R.LIMIT_S)
    monkeypatch.setattr(R, "UNFINISHED", [])
    return R


def _hang(_ns):
    """A check that swallows every Exception, as many of them do: the overrun must still get out."""
    end = time.monotonic() + 30
    while time.monotonic() < end:
        with contextlib.suppress(Exception):
            time.sleep(0.05)


def test_a_droppable_check_that_runs_out_is_left_and_named(budget, monkeypatch):
    monkeypatch.setattr(budget, "SEGMENT_S", 0.2)
    budget.segment("plan-drift")(_hang)({})
    assert [key for key, _s in budget.UNFINISHED] == ["plan-drift"]
    assert "plan-drift" in wlfix.import_wl("wl_checks").unfinished_note()


def test_no_droppable_check_starts_once_half_the_limit_is_spent(budget, monkeypatch):
    spent = budget.LIMIT_S * budget.DROP_SHARE + 1
    monkeypatch.setitem(budget._BUDGET, "t0", time.monotonic() - spent)
    ran: list[dict[str, bool]] = []
    budget.segment("plan-drift")(ran.append)({})
    budget.segment("roster")(ran.append)({"floor": True})
    assert ran == [{"floor": True}], "the FLOOR's checks still run"
    assert budget.UNFINISHED == [("plan-drift", 0)]


def test_a_floor_check_that_runs_out_blocks_and_names_what_did_not_run(budget, monkeypatch):
    monkeypatch.setitem(budget._BUDGET, "limit", 0.4)
    with pytest.raises(budget.OverrunError) as hit:
        budget.segment("ci-queue")(_hang)({})
    block = wlfix.import_wl("wl_checks").overrun_block(hit.value)
    assert block["decision"] == "block"
    assert "ci-queue" in block["reason"]
    assert "trapguard" in block["reason"], "the checks after it are named"
    assert budget.UNFINISHED == []


@pytest.mark.parametrize(
    ("key", "limit", "want", "item"),
    [
        ("plan-drift", "SEGMENT_S = 120.0", "CHECKS NOT FINISHED", True),
        # A stop with nothing to say answers with nothing, unless a check of it did not finish.
        ("plan-drift", "SEGMENT_S = 120.0", "CHECKS NOT FINISHED", False),
        ("roster", "LIMIT_S = 900.0", "RAN OUT OF TIME", True),
    ],
)
def test_the_real_hook_says_what_it_did_not_finish(wl, tmp_path, key, limit, want, item):
    """A copy of the hook whose plan-drift check hangs still gives its verdict and names the check; one whose roster check hangs blocks."""
    if item:
        wl.add_item("- [ ] (deadbeef) an open item")
    wl.say("done")
    copy = tmp_path / "tree" / ".claude" / "hooks" / "stop"
    copy.mkdir(parents=True)
    for name in ("config", "rediacc_hooks"):
        os.symlink(wlfix.STOP_DIR.parents[1] / name, copy.parents[1] / name)
    for path in wlfix.STOP_DIR.glob("*.py"):
        (copy / path.name).write_bytes(path.read_bytes())
    reg = copy / "wl_stopregistry.py"
    text = reg.read_text(encoding="utf-8")
    seconds = "3.0" if key == "plan-drift" else "12.0"
    for old, new in (
        (limit, limit.split("=")[0] + "= " + seconds),
        ('_BUDGET["limit"] = float(seconds)', "pass"),
    ):
        assert text.count(old) == 1, old
        text = text.replace(old, new)
    reg.write_text(text, encoding="utf-8")
    checks = copy / "wl_checks.py"
    mark = "def _stop_%s(ns):\n" % key.replace("-", "_")
    head, tail = checks.read_text(encoding="utf-8").split(mark)
    checks.write_text(head + mark + "    time.sleep(120)\n" + tail, encoding="utf-8")
    wl.hook = copy / "worklist.py"
    started = time.monotonic()
    got = wl.run()
    assert time.monotonic() - started < 90, "the hang was not cut"
    assert want in got.out, got.out[:600] + got.err[-600:]
    assert key in got.out
    if key == "roster":
        assert json.loads(got.out)["decision"] == "block"


def test_a_note_that_fails_never_loses_the_verdict(monkeypatch, capsys):
    core = wlfix.import_wl("wl_core")

    def broken():
        raise RuntimeError("no note")

    monkeypatch.setitem(core.EMIT_NOTE, "fn", broken)
    with pytest.raises(SystemExit):
        core.emit({"decision": "block", "reason": "stay"})
    said = json.loads(capsys.readouterr().out)
    assert said["decision"] == "block"
    assert said["reason"].startswith("stay")
    assert "no note" in said["reason"]


def test_an_option_that_can_change_the_answer_keeps_the_call_out_of_the_facts(repo, processes):
    core = wlfix.import_wl("wl_core")
    new, old = git(repo, "rev-parse", "HEAD"), git(repo, "rev-parse", "HEAD~1")
    ask = ["diff", "--name-only", old, new]
    core.git_run(repo, ask, opts=("--no-optional-locks",))
    started = len(processes)
    core.git_run(repo, ask, opts=("--no-optional-locks",))
    assert len(processes) == started, "CONTROL: the lock option changes no answer"
    core.git_run(repo, ask, opts=("-c", "core.quotePath=false"))
    assert len(processes) == started + 1


def _segments():
    tree = ast.parse(WL_CHECKS.read_text(encoding="utf-8"))
    fns = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
    return [(s.key, fns["_stop_" + s.key.replace("-", "_")]) for s in R.REGISTRY]


def _is_ns(node):
    return isinstance(node, ast.Name) and node.id == "ns"


def _reads(fn):
    """The names a segment loads from `ns` without first asking whether they are there."""
    asked, loaded = set(), set()
    for node in ast.walk(fn):
        if (
            isinstance(node, ast.Compare)
            and isinstance(node.ops[0], ast.In)
            and _is_ns(node.comparators[0])
            and isinstance(node.left, ast.Constant)
        ):
            asked.add(node.left.value)
        if (
            isinstance(node, ast.Subscript)
            and _is_ns(node.value)
            and isinstance(node.slice, ast.Constant)
            and isinstance(node.ctx, ast.Load)
        ):
            loaded.add(node.slice.value)
    return loaded - asked


def _exports(fn):
    return {
        cast("ast.Constant", el).value
        for node in ast.walk(fn)
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Attribute)
        and node.func.attr == "exports"
        for el in cast("ast.Tuple", node.args[1]).elts
    }


def test_no_droppable_check_holds_the_floor_or_a_name_a_later_one_needs():
    segments = _segments()
    problems, before = [], set()
    for at, (key, fn) in enumerate(segments):
        if key not in R.DROPPABLE:
            before |= _exports(fn)
            continue
        raised = {
            node.args[0].value
            for node in ast.walk(fn)
            if isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id == "vadd"
            and node.args
            and isinstance(node.args[0], ast.Constant)
        }
        later = set().union(*(_reads(f) for _k, f in segments[at + 1 :]))
        held, needed = sorted(raised & FLOOR.FLOOR), sorted((_exports(fn) & later) - before)
        if held or needed:
            problems.append((key, held, needed))
    assert not problems, problems
    assert R.DROPPABLE <= R.KEYS


def test_every_segment_is_bounded_by_its_own_key():
    for key, fn in _segments():
        marks = [
            cast("ast.Constant", d.args[0]).value
            for d in fn.decorator_list
            if isinstance(d, ast.Call)
            and isinstance(d.func, ast.Attribute)
            and d.func.attr == "segment"
        ]
        assert marks == [key]
