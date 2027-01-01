"""The "soaked pins available" advisory (agent/plans/PLAN-pins-command.md, T11).

The reader is driven against report.json files written into a scratch project. Every positive case has its control: the same report made stale, empty, malformed or absent says nothing. The effort row is checked against the real table, so an advisory the level never shows cannot pass.
"""

from __future__ import annotations

import ast
import datetime
import json
import subprocess
import time

import pytest

from rediacc_hooks.tests import wlfix

SP = wlfix.import_wl("wl_soakedpins")
E = wlfix.import_wl("wl_effort")

NOW = datetime.datetime(2026, 10, 15, 6, 0, 0, tzinfo=datetime.UTC)
FRESH = "2026-10-15T00:31:12.482Z"
STALE = "2026-10-10T00:31:12.482Z"


def put(root, doc):
    path = SP.report_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(doc if isinstance(doc, str) else json.dumps(doc), encoding="utf-8")


def pin(pid, frm, to):
    return {"id": pid, "from": frm, "to": to, "published": FRESH, "changes": []}


def test_a_fresh_report_with_soaked_pins_is_advised(tmp_path) -> None:
    put(
        tmp_path,
        {
            "now": FRESH,
            "pins": [pin("npm:zod", "4.6.7", "4.6.8"), pin("embed:tool", "1.0.0", "1.1.0")],
        },
    )
    assert SP.read(tmp_path, NOW) == [
        ("npm:zod", "4.6.7", "4.6.8"),
        ("embed:tool", "1.0.0", "1.1.0"),
    ]
    text = SP.advisory(tmp_path, NOW)
    assert text is not None
    assert "SOAKED PINS AVAILABLE (2" in text
    assert "npm:zod: 4.6.7 -> 4.6.8" in text
    assert "npm run pins -- apply-soaked" in text


@pytest.mark.parametrize(
    "doc",
    [
        {"now": FRESH, "pins": []},
        {"now": STALE, "pins": [pin("npm:zod", "1", "2")]},
        {"pins": [pin("npm:zod", "1", "2")]},
        {"now": "not a time", "pins": [pin("npm:zod", "1", "2")]},
        {"now": FRESH, "pins": "nope"},
        {"now": FRESH, "pins": [{"id": "", "to": "2"}, "junk"]},
        ["not", "a", "mapping"],
        "{ truncated",
        "",
    ],
)
def test_an_empty_stale_or_malformed_report_is_silence(tmp_path, doc) -> None:
    put(tmp_path, doc)
    assert SP.read(tmp_path, NOW) == []
    assert SP.advisory(tmp_path, NOW) is None


def test_no_report_is_silence(tmp_path) -> None:
    assert SP.advisory(tmp_path, NOW) is None


def test_a_long_list_is_capped_and_counted(tmp_path) -> None:
    put(
        tmp_path,
        {"now": FRESH, "pins": [pin("npm:p%d" % i, "1", "2") for i in range(SP.MAX_LISTED + 3)]},
    )
    text = SP.advisory(tmp_path, NOW)
    assert text is not None
    assert "(+3 more)" in text
    assert "npm:p%d:" % SP.MAX_LISTED not in text


def test_the_advisory_is_shown_at_on_and_hidden_at_off() -> None:
    table, problem = E.load()
    assert not problem
    assert "soaked-pins" in table["checks"]
    assert E.advises("soaked-pins", "on")
    assert not E.advises("soaked-pins", "off")


def _wired(monkeypatch, advisory):
    """wl_checks._soaked_pins_report with the report reader replaced and outq_add recorded."""
    checks = wlfix.import_wl("wl_checks")
    calls: list[tuple] = []
    monkeypatch.setattr(SP, "advisory", advisory)
    monkeypatch.setattr(checks.C, "project_start", lambda: "/nowhere")
    monkeypatch.setattr(checks.C, "project_root", lambda _start: "/nowhere")
    monkeypatch.setattr(checks, "outq_add", lambda *a, **k: calls.append((a, k)))
    return checks, calls


def test_the_stop_hook_queues_the_advisory_under_its_effort_key(monkeypatch) -> None:
    checks, calls = _wired(monkeypatch, lambda _root: "2 soaked pins")
    checks._soaked_pins_report("wl", "sid", {})
    assert calls == [(("wl", "sid", {}, "soaked-pins", "2 soaked pins", 3), {})]


def test_the_stop_hook_queues_nothing_without_an_advisory_and_never_raises(monkeypatch) -> None:
    checks, calls = _wired(monkeypatch, lambda _root: None)
    checks._soaked_pins_report("wl", "sid", {})
    assert calls == []

    def boom(_root):
        raise RuntimeError("unreadable report")

    checks, calls = _wired(monkeypatch, boom)
    checks._soaked_pins_report("wl", "sid", {})
    assert calls == []


# A class body runs when the function around it runs, so it is walked; the defs and lambdas inside it are not.
NESTED_SCOPES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)


def _calls_in(
    source: str, function: str, callee: str, argument_names: tuple[str, ...]
) -> list[ast.Call]:
    """The calls to `callee(*argument_names)` that `function` itself runs: its own body, class bodies included (they run with it), but not a def or lambda nested in it (which never runs unless something calls it)."""
    tree = ast.parse(source)
    found: list[ast.Call] = []
    for fn in ast.walk(tree):
        if not (isinstance(fn, ast.FunctionDef) and fn.name == function):
            continue
        stack: list[ast.AST] = list(fn.body)
        while stack:
            node = stack.pop()
            if isinstance(node, NESTED_SCOPES):
                continue
            stack.extend(ast.iter_child_nodes(node))
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Name)
                and node.func.id == callee
                and not node.keywords
                and [a.id if isinstance(a, ast.Name) else None for a in node.args]
                == list(argument_names)
            ):
                found.append(node)
    return found


RUN_STOP_ARGS = ("worklist", "session_id", "state_doc")


def test_run_stop_calls_the_soaked_pins_report() -> None:
    source = (wlfix.STOP_DIR / "wl_checks.py").read_text(encoding="utf-8")
    # run_stop's segments are `_stop_<key>(ns)` functions (PLAN-tooling-speed.md SP3), so the call may sit in run_stop or in one of them.
    holders = ["run_stop"] + [
        n.name
        for n in ast.parse(source).body
        if isinstance(n, ast.FunctionDef) and n.name.startswith("_stop_")
    ]
    assert any(_calls_in(source, fn, "_soaked_pins_report", RUN_STOP_ARGS) for fn in holders)


def test_the_call_finder_reads_the_enclosing_function_not_the_text() -> None:
    source = "def other():\n    _soaked_pins_report(a, b, c)\n\ndef run_stop():\n    return 1\n"
    assert _calls_in(source, "other", "_soaked_pins_report", ("a", "b", "c"))
    assert not _calls_in(source, "run_stop", "_soaked_pins_report", ("a", "b", "c"))


def test_the_call_finder_needs_the_exact_arguments() -> None:
    head = "def run_stop(worklist, session_id, state_doc):\n"
    for call in (
        "_soaked_pins_report()",
        "_soaked_pins_report(worklist)",
        "_soaked_pins_report(session_id, worklist, state_doc)",
        "_soaked_pins_report(worklist, session_id, state_doc, extra)",
        "_soaked_pins_report(worklist, session_id, state_doc=state_doc)",
        "_soaked_pins_report(worklist, session_id, {})",
    ):
        assert not _calls_in(
            head + "    " + call + "\n", "run_stop", "_soaked_pins_report", RUN_STOP_ARGS
        ), call
    good = head + "    _soaked_pins_report(worklist, session_id, state_doc)\n"
    assert _calls_in(good, "run_stop", "_soaked_pins_report", RUN_STOP_ARGS)


def test_the_call_finder_ignores_a_call_inside_a_nested_def() -> None:
    nested = (
        "def run_stop(worklist, session_id, state_doc):\n"
        "    def never_called():\n"
        "        _soaked_pins_report(worklist, session_id, state_doc)\n"
        "    return never_called\n"
    )
    assert not _calls_in(nested, "run_stop", "_soaked_pins_report", RUN_STOP_ARGS)
    inline = (
        "def run_stop(worklist, session_id, state_doc):\n"
        "    if worklist:\n"
        "        _soaked_pins_report(worklist, session_id, state_doc)\n"
    )
    assert _calls_in(inline, "run_stop", "_soaked_pins_report", RUN_STOP_ARGS)


def test_the_call_finder_walks_a_class_body_but_not_its_methods():
    in_class = (
        "def run_stop(worklist, session_id, state_doc):\n"
        "    class Holder:\n"
        "        _soaked_pins_report(worklist, session_id, state_doc)\n"
    )
    assert _calls_in(in_class, "run_stop", "_soaked_pins_report", RUN_STOP_ARGS)
    in_method = (
        "def run_stop(worklist, session_id, state_doc):\n"
        "    class Holder:\n"
        "        def method(self):\n"
        "            _soaked_pins_report(worklist, session_id, state_doc)\n"
    )
    assert not _calls_in(in_method, "run_stop", "_soaked_pins_report", RUN_STOP_ARGS)


# THE DAILY LOCAL ROUTE (PLAN-ciquick-gate-contract K6): once per UTC day, development tree only, result recorded.
DAY1 = datetime.datetime(2026, 11, 28, 6, 0, 0, tzinfo=datetime.UTC)
DAY1_LATE = datetime.datetime(2026, 11, 28, 23, 59, 0, tzinfo=datetime.UTC)
DAY2 = datetime.datetime(2026, 11, 29, 0, 1, 0, tzinfo=datetime.UTC)


def _stamp(root, day, **extra):
    path = SP.stamp_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"day": day, **extra}), encoding="utf-8")


def test_a_stale_stamp_runs_the_fake_apply_and_claims_the_day(tmp_path) -> None:
    _stamp(tmp_path, "2026-11-27", state="done", rc=0)
    spawned: list[str] = []
    claim = SP.run_daily(tmp_path, "development", DAY1, spawn=spawned.append)
    assert claim is not None
    assert spawned == [str(tmp_path)]
    assert json.loads(SP.stamp_path(tmp_path).read_text())["day"] == "2026-11-28"


def test_no_stamp_runs_it_too(tmp_path) -> None:
    spawned: list[str] = []
    assert SP.run_daily(tmp_path, "", DAY1, spawn=spawned.append) is not None
    assert spawned == [str(tmp_path)]


def test_a_same_day_stamp_does_not_run_it_again(tmp_path) -> None:
    spawned: list[str] = []
    SP.run_daily(tmp_path, "development", DAY1, spawn=spawned.append)
    # Control: a second stop later the same UTC day, then the next day.
    assert SP.run_daily(tmp_path, "development", DAY1_LATE, spawn=spawned.append) is None
    assert len(spawned) == 1
    assert SP.run_daily(tmp_path, "development", DAY2, spawn=spawned.append) is not None
    assert len(spawned) == 2


def _process(proc, pid: str, *argv: str, cwd: str = "/") -> None:
    (proc / pid).mkdir(parents=True)
    (proc / pid / "cwd").symlink_to(cwd)
    (proc / pid / "cmdline").write_bytes(b"\0".join(word.encode() for word in argv) + b"\0")


def test_a_heavy_run_in_the_tree_leaves_the_day_for_a_later_stop(tmp_path) -> None:
    """2027-01-01: the verb's `npm ci` took the packages away under a writer's whole vitest run."""
    proc, root = tmp_path / "proc", tmp_path / "tree"
    spawned: list[str] = []
    root.mkdir()
    wrapper = ".ci/rediacc_ci/dev/lease_weight.py"
    _process(proc, "41", "/usr/bin/python3", wrapper, "--heavy", str(root), "npx", "vitest", "run")

    def in_use(r) -> bool:
        return SP.tree_in_use(r, str(proc))

    assert SP.run_daily(root, "development", DAY1, spawn=spawned.append, in_use=in_use) is None
    assert spawned == []
    assert not SP.stamp_path(root).exists()
    (proc / "41" / "cmdline").unlink()
    assert SP.run_daily(root, "development", DAY1, spawn=spawned.append, in_use=in_use) is not None
    assert spawned == [str(root)]


def test_a_heavy_run_that_names_its_folder_from_within_is_seen(tmp_path) -> None:
    """Review 613e5bba.1: `--heavy .` is meant from the folder of the run, not from the one of the hook."""
    proc, root = tmp_path / "proc", tmp_path / "tree"
    (root / "packages").mkdir(parents=True)
    wrapper = ".ci/rediacc_ci/dev/lease_weight.py"
    _process(proc, "41", "python3", wrapper, "--heavy", "..", "npx", cwd=str(root / "packages"))
    assert SP.tree_in_use(root, str(proc)) is True
    assert SP.tree_in_use(tmp_path, str(proc)) is False


@pytest.mark.parametrize(
    "argv",
    [
        ("python3", ".ci/rediacc_ci/dev/lease_weight.py", "--heavy", "/another/checkout", "npx"),
        ("grep", ".ci/rediacc_ci/dev/lease_weight.py", "--heavy", "{root}", "x"),
        ("python3", "other.py", "--heavy", "{root}", "npx"),
        ("python3", ".ci/rediacc_ci/dev/lease_weight.py"),
    ],
)
def test_other_processes_do_not_hold_the_daily_route(tmp_path, argv) -> None:
    proc = tmp_path / "proc"
    _process(proc, "41", *(word.replace("{root}", str(tmp_path)) for word in argv))
    assert SP.tree_in_use(tmp_path, str(proc)) is False


def test_an_unreadable_proc_starts_nothing(tmp_path) -> None:
    assert SP.tree_in_use(tmp_path, str(tmp_path / "none")) is True


def test_the_landing_tree_never_runs_it(tmp_path) -> None:
    spawned: list[str] = []
    assert SP.run_daily(tmp_path, "landing", DAY1, spawn=spawned.append) is None
    assert spawned == []
    assert not SP.stamp_path(tmp_path).exists()
    # Control: the same tree as a development tree does run it.
    assert SP.run_daily(tmp_path, "development", DAY1, spawn=spawned.append) is not None


def test_a_lease_tree_never_runs_it(tmp_path) -> None:
    lease = tmp_path / ".claude" / "worktrees" / "d778be9d-12"
    lease.mkdir(parents=True)
    spawned: list[str] = []
    assert SP.run_daily(lease, "development", DAY1, spawn=spawned.append) is None
    assert spawned == []


def test_a_failing_spawn_never_raises(tmp_path) -> None:
    def boom(_root):
        raise OSError("no npm")

    assert SP.run_daily(tmp_path, "development", DAY1, spawn=boom) is None


def test_a_failing_spawn_releases_the_day_for_a_retry(tmp_path) -> None:
    """Review 86953e7c.2: a spawn that raises does not consume the day; the next stop is due again and the failure is recorded."""

    def boom(_root):
        raise OSError("no npm")

    SP.run_daily(tmp_path, "development", DAY1, spawn=boom)
    on_disk = json.loads(SP.stamp_path(tmp_path).read_text())
    assert on_disk["state"] == "spawn-failed"
    assert on_disk["failed_day"] == "2026-11-28"
    assert "no npm" in on_disk["error"]
    assert SP.due(tmp_path, "development", DAY1) is True
    # And a later spawn that works claims the day as usual.
    assert SP.run_daily(tmp_path, "development", DAY1, spawn=lambda _r: None) is not None
    assert SP.due(tmp_path, "development", DAY1) is False


def test_the_runner_records_its_result_under_the_claimed_day(tmp_path) -> None:
    SP.run_daily(tmp_path, "development", DAY1, spawn=lambda _r: None)
    ticks = iter([10.0, 14.5])
    res = SP.run_verb(tmp_path, runner=lambda _r: (0, "applied 2 pins"), clock=lambda: next(ticks))
    assert res["rc"] == 0
    assert res["seconds"] == 4.5
    on_disk = json.loads(SP.stamp_path(tmp_path).read_text())
    assert on_disk["day"] == "2026-11-28"
    assert on_disk["state"] == "done"
    assert "applied 2 pins" in on_disk["tail"]
    # Control: a failing verb records its rc and does not reopen the day.
    res = SP.run_verb(tmp_path, runner=lambda _r: (3, "refused"))
    assert json.loads(SP.stamp_path(tmp_path).read_text())["rc"] == 3
    assert SP.run_daily(tmp_path, "development", DAY1_LATE, spawn=lambda _r: None) is None


def test_a_raising_runner_is_recorded_as_a_failure(tmp_path) -> None:
    def boom(_r):
        raise RuntimeError("network down")

    res = SP.run_verb(tmp_path, runner=boom)
    assert res["rc"] == 1
    assert "network down" in res["tail"]


def test_the_verb_is_the_apply_soaked_verb_writing_the_report_dir() -> None:
    assert SP.VERB[:5] == ["npm", "run", "pins", "--", "apply-soaked"]
    assert SP.VERB[-1] == ".ci/cache/pins-soaked"
    # The hook only claims and spawns; the verb's budget sits under the Stop hook's 900 s.
    assert SP.VERB_TIMEOUT_S < 900


def test_run_stop_calls_the_daily_route() -> None:
    source = (wlfix.STOP_DIR / "wl_checks.py").read_text(encoding="utf-8")
    assert "_soaked_pins_daily(" in source
    assert "wl_soakedpins.run_daily(root, role)" in source


# THE RUNNER COMMITS ITS OWN BUMP (worklist #cdc8ca10): real git in a scratch repo, so the commit, the trailers and the pathspec are the real ones.


def _sh(cwd, *args):
    out = subprocess.run(args, cwd=cwd, capture_output=True, text=True, check=True)
    return out.stdout.strip()


def _bump_repo(tmp_path, with_task=True):
    _sh(tmp_path, "git", "init", "-q")
    _sh(tmp_path, "git", "config", "user.email", "t@example.com")
    _sh(tmp_path, "git", "config", "user.name", "t")
    (tmp_path / "pin.env").write_text("v=1\n")
    (tmp_path / "other.txt").write_text("keep\n")
    _sh(tmp_path, "git", "add", ".")
    trailer = "\n\nPR-TASK: abcd1234\n" if with_task else "\n"
    _sh(tmp_path, "git", "commit", "-q", "-m", "chore(pins): bump old 0 to 1" + trailer)
    epics = tmp_path / "agent/worklist"
    epics.mkdir(parents=True)
    (epics / "epics.jsonl").write_text('{"id": "abcd1234"}\n')
    # The verb's writes: a modified tracked site, plus someone else's dirty file the commit must not take.
    (tmp_path / "pin.env").write_text("v=2\n")
    (tmp_path / "other.txt").write_text("someone else's edit\n")
    draft = tmp_path / ".ci/cache/pins/s1/console.msg"
    draft.parent.mkdir(parents=True)
    draft.write_text("chore(pins): bump x 1 to 2\n\nbody\n")
    put(
        tmp_path,
        {
            "now": FRESH,
            "stamp": "s1",
            "task": None,
            "pins": [],
            "repos": [{"repo": ".", "paths": ["pin.env"], "added": [], "draft": str(draft)}],
        },
    )


def test_the_runner_commits_its_bump_with_a_resolved_task(tmp_path) -> None:
    _bump_repo(tmp_path)
    res = SP.commit_report(tmp_path)
    assert res["state"] == "committed", res
    body = _sh(tmp_path, "git", "log", "-1", "--format=%B")
    assert "PR-TASK: abcd1234" in body
    assert "Plan-Box: none -- " in body
    assert "Release-Note: none -- " in body
    assert _sh(tmp_path, "git", "show", "--name-only", "--format=", "HEAD") == "pin.env"
    # Another session's dirty file is left exactly as it was, and the bump itself is no longer dirty.
    assert _sh(tmp_path, "git", "status", "--short", "--", "pin.env") == ""
    assert (tmp_path / "other.txt").read_text() == "someone else's edit\n"


def test_no_resolvable_task_restores_the_writes_instead_of_leaving_them(tmp_path) -> None:
    # CONTROL for the case above: the same bump with no epic anywhere in history is not committed, and the restore verb runs.
    _bump_repo(tmp_path, with_task=False)
    calls = []

    def fake(_root, argv):
        calls.append(argv)
        return 0, ""

    res = SP.commit_report(tmp_path, runner=fake)
    assert res["state"] == "restored"
    assert calls == [[*SP.PINS_VERIFY, "s1"]]
    assert _sh(tmp_path, "git", "rev-list", "--count", "HEAD") == "1"


def test_a_task_the_ledger_does_not_declare_is_not_used(tmp_path) -> None:
    _bump_repo(tmp_path)
    (tmp_path / "agent/worklist/epics.jsonl").write_text('{"id": "ffffffff"}\n')
    assert SP.resolve_task(tmp_path) is None


def test_a_task_that_is_only_a_piece_of_a_declared_id_is_not_declared(tmp_path) -> None:
    """Review a635e2d1.2: a prefix of a declared id is not declared; the whole id is (control)."""
    (tmp_path / "agent/worklist").mkdir(parents=True)
    (tmp_path / "agent/worklist/epics.jsonl").write_text('{"id": "29d3123a", "covers": []}\n')
    assert not SP.task_declared(tmp_path, "29d312")
    assert not SP.task_declared(tmp_path, "9d3123a")
    assert SP.task_declared(tmp_path, "29d3123a")


def test_a_partial_or_covered_id_is_not_a_declared_task(tmp_path) -> None:
    """Review a635e2d1.2: a declared id is matched whole, never as a substring of the ledger text or as an id a row only covers."""
    _bump_repo(tmp_path)
    ledger = tmp_path / "agent/worklist/epics.jsonl"
    ledger.write_text('{"id": "abcd1234", "covers": ["99887766"]}\n')
    assert SP.task_declared(tmp_path, "abcd1234")
    assert not SP.task_declared(tmp_path, "abcd12")
    assert not SP.task_declared(tmp_path, "99887766")
    # Silent control: a trailer naming the partial id resolves to nothing, the whole one resolves.
    _sh(tmp_path, "git", "commit", "-q", "--allow-empty", "-m", "x\n\nPR-TASK: abcd12\n")
    assert SP.resolve_task(tmp_path) == "abcd1234"


def test_a_report_older_than_this_run_is_not_committed(tmp_path) -> None:
    _bump_repo(tmp_path)
    assert SP.commit_report(tmp_path, since=time.time() + 60)["state"] == "none"
    assert SP.commit_report(tmp_path / "nowhere")["state"] == "none"


def test_run_verb_records_the_commit_outcome_in_the_stamp(tmp_path) -> None:
    SP.run_daily(tmp_path, "development", DAY1, spawn=lambda _r: None)
    res = SP.run_verb(
        tmp_path, runner=lambda _r: (1, "x"), committer=lambda _r, _s: {"state": "committed"}
    )
    assert res["commit"] == {"state": "committed"}
    assert json.loads(SP.stamp_path(tmp_path).read_text())["commit"]["state"] == "committed"


def _report(tmp_path, **repo) -> None:
    draft = tmp_path / ".ci/cache/pins/s1/console.msg"
    base = {"repo": ".", "paths": ["pin.env"], "added": [], "draft": str(draft)}
    put(
        tmp_path,
        {"now": FRESH, "stamp": "s1", "task": None, "pins": [], "repos": [{**base, **repo}]},
    )


def test_a_task_the_report_names_but_the_ledger_does_not_declare_is_refused(tmp_path) -> None:
    """Review d1592fc1.1: the report's own `task` goes through the ledger like a resolved one."""
    _bump_repo(tmp_path)
    doc = json.loads(SP.report_path(tmp_path).read_text())
    doc["task"] = "deadbeef"
    SP.report_path(tmp_path).write_text(json.dumps(doc))
    res = SP.commit_report(tmp_path, runner=lambda _r, _a: (0, ""))
    assert res["state"] == "committed"
    body = _sh(tmp_path, "git", "log", "-1", "--format=%B")
    assert "PR-TASK: abcd1234" in body
    assert "deadbeef" not in body


def test_a_missing_ledger_fails_closed(tmp_path) -> None:
    """Review d1592fc1.2: no epic ledger means no task resolves, and the writes are restored."""
    _bump_repo(tmp_path)
    (tmp_path / "agent/worklist/epics.jsonl").unlink()
    assert SP.resolve_task(tmp_path) is None
    assert SP.commit_report(tmp_path, runner=lambda _r, _a: (0, ""))["state"] == "restored"


def test_another_sessions_edit_to_the_same_file_is_never_committed(tmp_path) -> None:
    """Review d1592fc1.3: a path already dirty before the verb ran is left alone and reported stuck."""
    _bump_repo(tmp_path)
    res = SP.commit_report(tmp_path, dirty_before={".": {"pin.env"}})
    assert res["state"] == "stuck"
    assert "pin.env" in res["error"]
    assert _sh(tmp_path, "git", "rev-list", "--count", "HEAD") == "1"


def test_an_unreadable_status_is_unknown_and_refuses_commit_and_restore(tmp_path) -> None:
    """Review a635e2d1.1: a failed `git status` is unknown, never clean. Nothing is committed and nothing is restored; the clean path still commits."""
    _bump_repo(tmp_path)
    restores = []

    def runner(_r, argv):
        restores.append(argv)
        return 0, ""

    def failing_git(_repo, _args):
        return 128, "fatal: boom"

    before = SP.dirty_paths(tmp_path, git=failing_git)
    assert before == {".": None}
    res = SP.commit_report(tmp_path, runner=runner, dirty_before=before)
    assert res["state"] == "stuck"
    assert "unreadable" in res["error"]
    assert restores == []
    assert _sh(tmp_path, "git", "rev-list", "--count", "HEAD") == "1"
    # A repo absent from dirty_before is unknown too.
    assert SP.commit_report(tmp_path, runner=runner, dirty_before={})["state"] == "stuck"
    # Control: a readable status that holds only another session's file commits.
    res = SP.commit_report(tmp_path, runner=runner, dirty_before={".": {"other.txt"}})
    assert res["state"] == "committed"
    assert _sh(tmp_path, "git", "rev-list", "--count", "HEAD") == "2"


def test_dirty_paths_reads_the_tracked_changes_of_the_checkout(tmp_path) -> None:
    _bump_repo(tmp_path)
    assert SP.dirty_paths(tmp_path)["."] == {"pin.env", "other.txt"}


def test_a_report_without_a_drafted_message_is_stuck_or_restored(tmp_path) -> None:
    """Review d1592fc1.4: the no-drafted-message branch, with the restore failing and then succeeding."""
    _bump_repo(tmp_path)
    _report(tmp_path, draft=None)
    res = SP.commit_report(tmp_path, runner=lambda _r, _a: (1, "restore failed"))
    assert res["state"] == "stuck"
    assert "no drafted message" in res["error"]
    assert SP.commit_report(tmp_path, runner=lambda _r, _a: (0, ""))["state"] == "restored"


def test_a_later_repo_failing_after_a_commit_is_stuck_and_never_restored(tmp_path) -> None:
    """Review d1592fc1.4: one commit landed (the submodule), then the root cannot commit, so the restore must not run."""
    _bump_repo(tmp_path)
    sub = tmp_path / "sub"
    sub.mkdir()
    for args in (
        ("init", "-q"),
        ("config", "user.email", "t@example.com"),
        ("config", "user.name", "t"),
    ):
        _sh(sub, "git", *args)
    (sub / "x").write_text("1\n")
    _sh(sub, "git", "add", ".")
    _sh(sub, "git", "commit", "-q", "-m", "first")
    (sub / "x").write_text("2\n")
    doc = json.loads(SP.report_path(tmp_path).read_text())
    draft = doc["repos"][0]["draft"]
    doc["repos"][0]["paths"] = ["no-such-path"]
    doc["repos"].append({"repo": "sub", "paths": ["x"], "added": [], "draft": draft})
    SP.report_path(tmp_path).write_text(json.dumps(doc))
    calls = []

    def runner(_r, a):
        calls.append(a)
        return (0, "")

    res = SP.commit_report(tmp_path, runner=runner)
    assert res["state"] == "stuck", res
    assert [c["repo"] for c in res["commits"]] == ["sub"]
    assert calls == []


def test_a_repo_outside_the_checkout_is_refused(tmp_path) -> None:
    """Review d1592fc1.5: `..` or an absolute repo never reaches git."""
    _bump_repo(tmp_path)
    for bad in ("..", "/tmp"):
        _report(tmp_path, repo=bad)
        res = SP.commit_report(tmp_path, runner=lambda _r, _a: (0, ""))
        assert "outside the checkout" in res["error"], res
