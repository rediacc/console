"""check_pytest's two records: the last green commit (PLAN-ciquick-cpu W11) and the last finished red run (operator order of 2026-12-24).

The impact base used to live in scope.json, which every run deletes at its start, so after any red run the base fell back to the push base and the next run printed `pytest-impact: FULL`. The last-green record lives in `.ci/cache/quality-pytest/last-green.json`, written only by a green whole-suite or impact run over a clean tree and never deleted at run start; scope.json stays the per-run receipt. With no record, the base is the newest green ci:quick receipt this root judged, then the push base.

A finished red run writes `last-judged.json` beside it: its commit, every test file with a red, errored, skipped or slow test, and the chain of partial runs since every test was last judged. The next run takes the newer of the two as its base and always adds the listed files.

THE PLANTED DEFECTS: skip the `record_red` calls, and `test_after_a_red_run_the_next_base_is_that_commit_and_the_red_file_is_selected` reds. Drop `basis.files` from `with_files`, and the same test reds on the selection. Drop any one refusal in `_judge_red`, and its case of `test_a_run_that_proves_nothing_writes_no_record` reds.
"""

import datetime
import json
import os
import pathlib
import re
import subprocess
import sys
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import check_pytest, log, paths, pytest_impact, workflows
from rediacc_ci.policy_paths import policy_path

if TYPE_CHECKING:
    from collections.abc import Callable

SELECTED = "t/test_one.py"
OTHER = "t/test_two.py"
CLEAN = check_pytest.CLEAN_DIRTY_DIGEST
RED_SELECTED = {SELECTED + "::test_one": "failure"}
RED_OTHER = {OTHER + "::test_n3": "failure"}
# The files the fake selection counts, enough that a listed file or two stays under the 40% limit.
TOTAL = 10
NOW = datetime.datetime(2026, 12, 24, 12, 0, 0, tzinfo=datetime.UTC)


def _git(repo: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(repo), *args], check=True, capture_output=True, text=True
    ).stdout.strip()


def _init(repo: pathlib.Path) -> None:
    repo.mkdir(parents=True, exist_ok=True)
    _git(repo, "init", "-q", "-b", "main")
    _git(repo, "config", "user.email", "fixture@example.invalid")
    _git(repo, "config", "user.name", "fixture")
    _git(repo, "config", "commit.gpgsign", "false")


def _commit(repo: pathlib.Path, msg: str) -> str:
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", msg)
    return _git(repo, "rev-parse", "HEAD")


class Gate:
    """A committed fixture repo with check_pytest's seams faked. `outcomes` gives a test (`<file>::<name>`) another junit result than a pass, `unimported` holds the files that fail at collection, `asked` holds each base the impact selection was handed, `during` runs while the suite does, and `edit` changes what the suite reports."""

    def __init__(self, root: pathlib.Path) -> None:
        self.root = root
        self.outcomes: dict[str, str] = {}
        self.unimported: set[str] = set()
        self.during: Callable[[], object] = lambda: None
        self.edit: Callable[[int, str], tuple[int, str]] = lambda rc, out: (rc, out)
        self.now = NOW
        self.asked: list[str | None] = []
        self.calls: list[list[str]] = []

    @property
    def record_path(self) -> pathlib.Path:
        return self.root / str(check_pytest.LAST_GREEN_RELPATH)

    @property
    def scope_path(self) -> pathlib.Path:
        return self.root / str(check_pytest.SCOPE_RELPATH)

    def record(self) -> dict:
        return json.loads(self.record_path.read_text(encoding="utf-8"))

    @property
    def judged_path(self) -> pathlib.Path:
        return self.root / ".ci/cache/quality-pytest/last-judged.json"

    def judged(self) -> dict:
        return json.loads(self.judged_path.read_text(encoding="utf-8"))

    def files_run(self) -> list[str]:
        """The test files the last pytest run was handed; empty is the whole suite."""
        return [a for a in self.calls[-1] if a.endswith(".py")]

    def run(self, argv: list[str], outcomes: dict[str, str] | None = None) -> int:
        """One gate run whose tests end as `outcomes` says."""
        self.outcomes = outcomes or {}
        return check_pytest.main(argv)

    def suite(self, args: list[str]) -> tuple[int, str]:
        """What pytest would do with `args`: the junit it writes, its exit code and its output."""
        files = [a for a in args if a.endswith(".py")] or [SELECTED, OTHER]
        cases, passed, bad = [], 0, 0
        for rel in files:
            dotted = rel[: -len(".py")].replace("/", ".")
            if rel in self.unimported:
                cases.append('<testcase classname="" name="%s"><error/></testcase>' % dotted)
                bad += 1
                continue
            for name in re.findall(r"^def (test_\w+)", (self.root / rel).read_text(), re.MULTILINE):
                kind = self.outcomes.get("%s::%s" % (rel, name))
                passed += kind in (None, "slow")
                bad += kind in ("failure", "error")
                cases.append(
                    '<testcase classname="%s" name="%s" time="%s">%s</testcase>'
                    % (
                        dotted,
                        name,
                        "60" if kind == "slow" else "0.1",
                        "" if kind in (None, "slow") else "<%s/>" % kind,
                    )
                )
        junit = pathlib.Path(args[args.index("--junitxml") + 1])
        junit.parent.mkdir(parents=True, exist_ok=True)
        junit.write_text(
            "<testsuites><testsuite>%s</testsuite></testsuites>" % "".join(cases), encoding="utf-8"
        )
        return (1 if bad else 0), "collected %d items\n%s%d passed, 1 warning in 0.10s\n" % (
            len(cases),
            "%d failed, " % bad if bad else "",
            passed,
        )

    def next_commit(self, msg: str) -> str:
        (self.root / "pkg.txt").write_text(msg + "\n", encoding="utf-8")
        return _commit(self.root, msg)


@pytest.fixture
def gate(tmp_path: pathlib.Path, monkeypatch) -> Gate:
    root = tmp_path / "repo"
    _init(root)
    (root / ".gitignore").write_text(".ci/cache/\n", encoding="utf-8")
    (root / "pyproject.toml").write_text(
        '[tool.pytest.ini_options]\ntestpaths = ["t"]\n', encoding="utf-8"
    )
    (root / "t").mkdir()
    (root / SELECTED).write_text(
        "def test_one():\n    pass\n\ndef test_one_b():\n    pass\n", encoding="utf-8"
    )
    body = "".join("def test_n%d():\n    pass\n" % i for i in range(check_pytest.MIN_TESTS))
    (root / OTHER).write_text(body, encoding="utf-8")
    allow = policy_path("pytest-slow-allow.json", root)
    allow.parent.mkdir(parents=True, exist_ok=True)
    allow.write_text('{"entries": []}', encoding="utf-8")
    _commit(root, "fixture")
    g = Gate(root)

    monkeypatch.setattr(check_pytest.paths, "repo_root", lambda: root)
    monkeypatch.setattr(check_pytest, "resolve_pytest", lambda _root: "pytest")
    monkeypatch.setattr(check_pytest, "selftest", lambda *_a, **_k: True)
    monkeypatch.setattr(log, "emit_finding", lambda *_a, **_k: None)
    monkeypatch.setattr(check_pytest, "utc_now", lambda: g.now, raising=False)
    # A 60 s test is over the threshold in every re-time, so the ratchet's verdict is known without its serial runs.
    monkeypatch.setattr(
        check_pytest, "slow_ratchet", lambda *_a: int("slow" in g.outcomes.values())
    )
    monkeypatch.delenv("CI", raising=False)

    def fake_run(_bin, _root, args=None, **_kw):
        args = list(args or [])
        g.calls.append(args)
        rc, out = g.suite(args)
        g.during()
        return g.edit(rc, out)

    monkeypatch.setattr(check_pytest, "run_pytest", fake_run)

    def fake_select(_root, base=None):
        g.asked.append(base)
        return pytest_impact.Selection(
            "impact",
            "1 changed file(s)",
            files=[SELECTED],
            total=TOTAL,
            smoke=1,
            digest="cd" * 32,
            why={SELECTED: "smoke"},
            smoke_files=[SELECTED],
        )

    monkeypatch.setattr(check_pytest, "select_impact", fake_select)
    return g


def test_a_green_run_writes_the_record(gate: Gate, capsys):
    assert check_pytest.main([]) == check_pytest.EXIT_OK
    rec = gate.record()
    assert rec["head"] == _git(gate.root, "rev-parse", "HEAD")
    assert rec["python"] == sys.version
    assert rec["mapDigest"] == "cd" * 32
    assert "pytest-last-green: " in capsys.readouterr().out


def test_after_a_red_run_the_next_base_is_that_commit_and_the_red_file_is_selected(
    gate: Gate, capsys
):
    assert gate.run(["--full"]) == check_pytest.EXIT_OK
    green = gate.record()["head"]
    red = gate.next_commit("red")
    assert gate.run(["--full"], RED_OTHER) == check_pytest.EXIT_FAIL
    assert gate.record()["head"] == green, "a red run rewrote the last-green record"
    fixed = gate.next_commit("fix")
    capsys.readouterr()
    gate.asked.clear()
    assert gate.run([]) == check_pytest.EXIT_OK
    out = capsys.readouterr().out
    assert gate.asked == [red], "the run after a red was not based on the commit it judged"
    assert gate.files_run() == [SELECTED, OTHER], "the red file was not selected again"
    assert "FULL" not in out, out
    assert "base = the last finished run %s" % red[:12] in out
    # Green now, so nothing is listed and the next run starts from this commit.
    assert not gate.judged_path.exists()
    gate.next_commit("after")
    gate.asked.clear()
    assert gate.run([]) == check_pytest.EXIT_OK
    assert gate.asked == [fixed]
    assert gate.files_run() == [SELECTED]


def test_a_file_stays_listed_until_it_has_passed(gate: Gate):
    gate.run(["--full"], RED_OTHER)
    gate.next_commit("still red")
    assert gate.run([], RED_OTHER) == check_pytest.EXIT_FAIL
    assert gate.judged()["files"] == [OTHER]
    head = gate.next_commit("another red")
    assert gate.run([], RED_SELECTED) == check_pytest.EXIT_FAIL
    assert OTHER in gate.files_run()
    assert gate.judged()["files"] == [SELECTED], "a file that passed must leave the list"
    assert gate.judged()["head"] == head


@pytest.mark.parametrize("kind", ["failure", "error", "skipped", "slow"])
def test_every_kind_of_unproven_test_is_listed(gate: Gate, kind: str):
    assert gate.run(["--full"], {OTHER + "::test_n3": kind}) == check_pytest.EXIT_FAIL
    assert gate.judged()["files"] == [OTHER]


def test_a_file_that_failed_to_import_is_listed_and_the_run_is_not_complete(
    gate: Gate, monkeypatch
):
    gate.unimported = {SELECTED}
    # A parametrised suite collects more tests than it defines, which is how it clears the corpus floor with one small file missing.
    corpus = check_pytest.corpus_test_count
    monkeypatch.setattr(check_pytest, "corpus_test_count", lambda d: corpus(d) - 2)
    assert gate.run(["--full"]) == check_pytest.EXIT_FAIL
    assert gate.judged()["files"] == [SELECTED]
    assert gate.judged()["chain"]["complete"] is None


def test_a_file_that_lost_one_result_is_listed(gate: Gate):
    """One test of a file gave no result, a second file is red: both must run again."""
    junit = check_pytest.junit_xml_path(gate.root)

    def lose_one() -> None:
        text = junit.read_text(encoding="utf-8")
        junit.write_text(text.replace('name="test_one_b"', 'name="test_one[again]"'), "utf-8")

    gate.during = lose_one
    gate.run(["--full"], RED_OTHER)
    assert gate.judged()["files"] == [SELECTED, OTHER]


def test_a_fixture_named_like_a_test_is_not_expected_to_have_a_result():
    body = (
        "import pytest\n@pytest.fixture\ndef test_a():\n    pass\n"
        "@pytest.fixture(scope='module')\ndef test_b():\n    pass\n"
        "def test_c():\n    pass\nclass TestD:\n    def test_e(self):\n        pass\n"
    )
    assert check_pytest.expected_tests(body) == {"test_c", "TestD::test_e"}


REPORT_EDITS = {
    "killed": (lambda _rc, out: (-9, out), "did not finish"),
    "usage error": (lambda _rc, out: (4, out), "did not finish"),
    "too few collected": (
        lambda rc, out: (rc, out.replace("collected 152", "collected 40")),
        "collected fewer tests",
    ),
    "no summary": (lambda rc, out: (rc, out.splitlines()[0] + "\n"), "no summary line"),
    "tripwire": (
        lambda rc, out: (rc, "TREE TRIPWIRE: 1 path(s) under t changed\n" + out),
        "tripwire",
    ),
    "xpassed": (
        lambda rc, out: (rc, out.replace(" passed", " passed, 1 xpassed")),
        "expected to fail",
    ),
    "lost results": (
        lambda rc, out: (rc, out.replace("collected 152", "collected 153")),
        "the junit holds 152 result(s)",
    ),
    "a pass too many": (
        lambda rc, out: (rc, out.replace("151 passed", "150 passed")),
        "151 passed; pytest collected 152, 150 passed",
    ),
}


@pytest.mark.parametrize("case", sorted(REPORT_EDITS))
def test_a_run_that_proves_nothing_writes_no_record(gate: Gate, capsys, case: str):
    plain = gate.edit
    gate.edit, why = REPORT_EDITS[case]
    assert gate.run(["--full"], RED_OTHER) == check_pytest.EXIT_FAIL
    assert not gate.judged_path.exists()
    out = capsys.readouterr().out
    assert "pytest-last-judged: kept (" in out
    assert why in out
    # The same run unedited writes one, so the refusal above is the edit's.
    gate.edit = plain
    gate.run(["--full"], RED_OTHER)
    assert gate.judged_path.exists()


def test_a_timed_out_run_writes_no_record(gate: Gate):
    """A killed pytest leaves no junit, and `run_pytest` returns its timeout as exit 1."""
    gate.during = check_pytest.junit_xml_path(gate.root).unlink
    assert gate.run(["--full"], RED_OTHER) == check_pytest.EXIT_FAIL
    assert not gate.judged_path.exists()


def test_a_red_no_test_file_explains_writes_no_record(gate: Gate, capsys):
    gate.edit = lambda _rc, out: (1, out)
    assert gate.run(["--full"]) == check_pytest.EXIT_FAIL
    assert not gate.judged_path.exists()
    assert "no test file explains the red" in capsys.readouterr().out


def test_a_dirty_tree_or_a_moved_head_writes_no_record_and_keeps_the_last(gate: Gate):
    gate.run(["--full"], RED_OTHER)
    before = gate.judged()
    # HEAD moves while the suite runs, and the tree is clean again at its end.
    gate.during = lambda: gate.next_commit("moved %d" % len(gate.calls))
    assert gate.run(["--full"], RED_SELECTED) == check_pytest.EXIT_FAIL
    assert gate.judged() == before
    assert gate.run(["--full"]) == check_pytest.EXIT_OK
    assert not gate.record_path.exists(), "a green run named a HEAD it did not start at"
    gate.during = lambda: None
    (gate.root / "pkg.txt").write_text("edited, not committed\n", encoding="utf-8")
    assert gate.run(["--full"], RED_SELECTED) == check_pytest.EXIT_FAIL
    assert gate.judged() == before
    assert gate.run([]) == check_pytest.EXIT_OK
    assert gate.judged() == before, "a dirty green dropped a file no commit proved"


def test_an_explicit_base_claims_nothing(gate: Gate):
    gate.run(["--full"], RED_OTHER)
    before = gate.judged()
    gate.next_commit("next")
    for outcomes in ({}, RED_SELECTED):
        gate.run(["--base", "main"], outcomes)
        assert gate.files_run() == [SELECTED]
        assert gate.judged() == before
        assert not gate.record_path.exists()


def test_a_partial_run_says_so_first_and_last(gate: Gate, capsys):
    gate.run(["--full"])
    complete = gate.record()["head"]
    red = gate.next_commit("red")
    capsys.readouterr()
    gate.run([], RED_SELECTED)
    line = "partial: 1 of 10 files, base %s, last complete %s" % (complete[:12], complete[:12])
    out = capsys.readouterr().out.splitlines()
    assert out.count(line) == 2
    assert out[-1] == line
    gate.next_commit("fix")
    gate.run([])
    line = "partial: 1 of 10 files, base %s, last complete %s" % (red[:12], complete[:12])
    assert capsys.readouterr().out.count(line) == 2
    gate.run(["--full"])
    assert "partial:" not in capsys.readouterr().out


def test_the_sixth_partial_run_in_a_row_is_a_complete_one(gate: Gate, capsys):
    gate.run(["--full"])
    complete = gate.record()["head"]
    for i in range(5):
        gate.next_commit("partial %d" % i)
        # Red and green alike extend the chain.
        gate.run([], RED_SELECTED if i % 2 else {})
        assert gate.files_run() == [SELECTED], i
    head = gate.next_commit("sixth")
    capsys.readouterr()
    assert gate.run([]) == check_pytest.EXIT_OK
    assert gate.files_run() == [], "the chain of partial runs has no end"
    assert (
        "pytest-impact: FULL (last complete run %s is 5 partial run(s) ago, limit 5)"
        % complete[:12]
        in capsys.readouterr().out
    )
    assert gate.record()["chain"] == {
        "complete": head,
        "since": "2026-12-24T12:00:00Z",
        "partials": 0,
    }
    gate.next_commit("after")
    gate.run([])
    assert gate.files_run() == [SELECTED]


@pytest.mark.parametrize("complete", [True, False], ids=["known", "unknown"])
def test_a_complete_run_is_due_after_a_day(gate: Gate, capsys, complete: bool):
    """With no complete run on record the day starts at the first partial one."""
    gate.run(["--full"] if complete else [])
    gate.next_commit("within the day")
    gate.now = NOW + datetime.timedelta(hours=24)
    gate.run([])
    assert gate.files_run() == [SELECTED]
    gate.next_commit("past it")
    gate.now += datetime.timedelta(seconds=1)
    capsys.readouterr()
    gate.run([])
    assert gate.files_run() == []
    assert "limit 24 h" in capsys.readouterr().out


def test_a_complete_red_run_restarts_the_chain(gate: Gate):
    head = _git(gate.root, "rev-parse", "HEAD")
    gate.run(["--full"], RED_OTHER)
    assert gate.judged()["chain"]["complete"] == head
    gate.next_commit("next")
    gate.run([], RED_OTHER)
    chain = gate.judged()["chain"]
    assert (chain["complete"], chain["partials"]) == (head, 1)


def _edit_judged(gate: Gate, **fields) -> None:
    gate.judged_path.write_text(json.dumps(gate.judged() | fields), encoding="utf-8")


def test_the_newer_record_is_the_base_and_the_list_is_added_either_way(gate: Gate):
    gate.run(["--full"])
    green = gate.record()["head"]
    red = gate.next_commit("red")
    gate.run(["--full"], RED_OTHER)
    gate.next_commit("next")
    cases = [
        ({}, red),
        ({"finishedAt": "2026-12-24T11:59:59Z"}, green),
        ({"finishedAt": "2026-12-24T12:00:00Z", "python": "2.7.0 (older)"}, green),
        ({"python": sys.version, "head": "0" * 40}, green),
    ]
    for fields, base in cases:
        _edit_judged(gate, **fields)
        basis = check_pytest.next_basis(gate.root, NOW)
        assert (basis.base, basis.files, basis.forced) == (base, (OTHER,), None), fields


def test_a_listed_file_that_was_deleted_is_not_asked_for(gate: Gate):
    gate.run(["--full"], RED_OTHER)
    _edit_judged(gate, files=["t/test_gone.py", OTHER])
    assert check_pytest.next_basis(gate.root, NOW).files == (OTHER,)


@pytest.mark.parametrize(
    "text",
    [
        "{not json",
        "[]",
        '{"schema": 1}',
        '{"schema": 99, "files": []}',
        '{"schema": 1, "files": []}',
    ],
)
def test_a_record_that_cannot_be_read_means_every_test(gate: Gate, capsys, text: str):
    gate.run(["--full"])
    gate.judged_path.write_text(text, encoding="utf-8")
    assert gate.run([]) == check_pytest.EXIT_OK
    assert gate.files_run() == []
    assert "cannot be read" in capsys.readouterr().out
    assert not gate.judged_path.exists()


def test_the_listed_files_count_toward_the_selection_limit():
    chosen = pytest_impact.Selection("impact", "1 changed file(s)", files=["a.py"], total=10)
    assert pytest_impact.with_files(chosen, ["a.py"]) is chosen
    four = pytest_impact.with_files(chosen, ["d.py", "c.py", "b.py"])
    assert (four.scope, four.files) == ("impact", ["a.py", "b.py", "c.py", "d.py"])
    five = pytest_impact.with_files(chosen, ["b.py", "c.py", "d.py", "e.py"])
    assert five.scope == "full"
    assert "above 40%" in five.reason
    whole = pytest_impact.full("pyproject.toml changed", total=10)
    assert pytest_impact.with_files(whole, ["b.py"]) is whole


def test_ci_reads_no_record_and_writes_no_red_one(gate: Gate, monkeypatch, capsys):
    gate.run(["--full"])
    gate.next_commit("red")
    gate.run([], RED_OTHER | RED_SELECTED)
    planted = gate.judged_path.read_bytes()
    monkeypatch.setenv("CI", "true")
    monkeypatch.setattr(check_pytest, "read_records", lambda _r: pytest.fail("CI read a record"))
    gate.asked.clear()
    capsys.readouterr()
    assert gate.run([], RED_OTHER) == check_pytest.EXIT_FAIL
    assert gate.asked == []
    assert gate.files_run() == [], "a record narrowed a CI run"
    assert "partial:" not in capsys.readouterr().out
    assert gate.judged_path.read_bytes() == planted
    legs = [{"index": 1, "ids": ["pytest:" + OTHER]}]
    (gate.root / "shards.json").write_text(
        json.dumps({"lane": "quality-pytest", "of": 1, "legs": legs}), encoding="utf-8"
    )
    assert gate.run(["--shard-manifest", "shards.json", "--shard", "1/1"]) == check_pytest.EXIT_OK
    assert gate.files_run() == [OTHER]


RECORD_DIR = ".ci/cache/quality-pytest"


def _restores_the_records(step: dict) -> bool:
    """A step that brings files back into the record directory: a cache or a downloaded artifact whose path is that directory, holds it, or lies in it."""
    uses = str(step.get("uses") or "")
    if not ("cache" in uses or "download-artifact" in uses):
        return False
    lines = str((step.get("with") or {}).get("path") or "").split()
    held = [p.removeprefix("./").rstrip("/*") for p in lines]
    return any((RECORD_DIR + "/").startswith(p + "/") or p.startswith(RECORD_DIR) for p in held)


def test_no_workflow_step_restores_the_records():
    """GitHub's runners start without the two records: git ignores the directory, and no step brings it back."""
    root = paths.repo_root()
    steps = []
    for f in sorted((root / ".github").rglob("*.yml")):
        text = f.read_text(encoding="utf-8")
        if "cache" not in text and "download-artifact" not in text:
            continue
        doc = workflows.load(f)
        if not isinstance(doc, dict):
            continue
        for job in [*(doc.get("jobs") or {}).values(), doc.get("runs") or {}]:
            steps += [(f.name, s) for s in job.get("steps") or []]
    assert len(steps) > 100, "the workflow reader sees no steps"
    assert [n for n, s in steps if _restores_the_records(s)] == []
    for path in (RECORD_DIR + "/", ".ci/cache", "./.ci/cache/quality-pytest/last-judged.json"):
        assert _restores_the_records({"uses": "actions/cache@v4", "with": {"path": path}}), path
    assert not _restores_the_records({"uses": "actions/cache@v4", "with": {"path": ".ci/cache/x"}})
    assert _git(root, "ls-files", "--", ".ci/cache") == ""
    assert _git(root, "check-ignore", RECORD_DIR + "/last-judged.json")


def test_control_scope_json_is_still_removed_at_run_start(gate: Gate):
    assert check_pytest.main([]) == check_pytest.EXIT_OK
    assert gate.scope_path.is_file()
    assert gate.run([], RED_SELECTED) == check_pytest.EXIT_FAIL
    assert not gate.scope_path.exists(), "a red run left the previous green's scope.json"


def test_a_shard_leg_green_writes_no_record(gate: Gate):
    manifest = gate.root / "shards.json"
    manifest.write_text(
        json.dumps(
            {"lane": "quality-pytest", "of": 1, "legs": [{"index": 1, "ids": ["pytest:" + OTHER]}]}
        ),
        encoding="utf-8",
    )
    rc = check_pytest.main(["--shard-manifest", "shards.json", "--shard", "1/1"])
    assert rc == check_pytest.EXIT_OK
    assert gate.scope_path.is_file(), "the shard leg was not green, so this proves nothing"
    assert not gate.record_path.exists(), "one shard leg proves its leg, not the suite at head"


def test_write_scope_shard_flag_leaves_the_record_alone(gate: Gate):
    check_pytest.write_scope(gate.root, {"pytestScope": "full", "collected": 1}, whole=False)
    assert gate.scope_path.is_file()
    assert not gate.record_path.exists(), "a shard-leg scope wrote a last-green record"


def test_a_green_run_over_uncommitted_edits_keeps_the_previous_record(gate: Gate):
    check_pytest.write_scope(gate.root, {"pytestScope": "impact", "collected": 1})
    green = gate.record()["head"]
    gate.next_commit("next")
    (gate.root / "pkg.txt").write_text("edited, not committed\n", encoding="utf-8")
    check_pytest.write_scope(gate.root, {"pytestScope": "impact", "collected": 1})
    assert gate.record()["head"] == green, "a dirty green named a commit it did not prove"
    assert check_pytest.last_green_base(gate.root) == green


def _write_record(root: pathlib.Path, head: str, python: str) -> None:
    target = root / str(check_pytest.LAST_GREEN_RELPATH)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps({"head": head, "python": python}), encoding="utf-8")


def _receipt(
    receipts: pathlib.Path,
    name: str,
    *,
    head: str,
    judged: pathlib.Path,
    finished: str,
    verdict: str = "ok",
    dirty: str = CLEAN,
    stable: bool = True,
) -> None:
    receipts.mkdir(parents=True, exist_ok=True)
    (receipts / ("%s.json" % name)).write_text(
        json.dumps(
            {
                "schema": 2,
                "head": head,
                "judgedRoot": str(judged),
                "finishedAt": finished,
                "dirtyDigest": dirty,
                "stable": stable,
                "gates": {"check:ci-pytest": {"verdict": verdict}},
            }
        ),
        encoding="utf-8",
    )


@pytest.fixture
def history(tmp_path: pathlib.Path):
    repo = tmp_path / "repo"
    _init(repo)
    (repo / "a.txt").write_text("1\n", encoding="utf-8")
    first = _commit(repo, "first")
    (repo / "a.txt").write_text("2\n", encoding="utf-8")
    second = _commit(repo, "second")
    (repo / "a.txt").write_text("3\n", encoding="utf-8")
    _commit(repo, "third")
    return repo, first, second


def test_the_record_wins_and_its_guards_hold(history):
    repo, first, second = history
    receipts = repo / ".ci" / "cache" / "receipts"
    _receipt(receipts, "r2", head=second, judged=repo, finished="2026-11-22T02:00:00Z")
    _write_record(repo, first, sys.version)
    assert check_pytest.last_green_base(repo) == first, "the record must win over a receipt"
    _write_record(repo, first, "2.7.0 (an older interpreter)")
    assert check_pytest.last_green_base(repo) is None, (
        "another Python is another suite, and a receipt cannot say which Python it ran"
    )
    orphan = _git(repo, "commit-tree", _git(repo, "rev-parse", "HEAD^{tree}"), "-m", "elsewhere")
    _write_record(repo, orphan, sys.version)
    assert check_pytest.last_green_base(repo) is None, (
        "a head HEAD does not descend from is no base"
    )


def test_with_no_record_the_newest_green_receipt_of_this_root_is_the_base(history, tmp_path):
    repo, first, second = history
    receipts = repo / ".ci" / "cache" / "receipts"
    assert check_pytest.last_green_base(repo) is None, (
        "no record and no receipt leave the push base"
    )
    _receipt(receipts, "old", head=first, judged=repo, finished="2026-11-22T01:00:00Z")
    assert check_pytest.last_green_base(repo) == first
    _receipt(receipts, "green", head=second, judged=repo, finished="2026-11-22T02:00:00Z")
    assert check_pytest.last_green_base(repo) == second, "the newest green receipt is the base"
    _receipt(
        receipts, "red", head=second, judged=repo, finished="2026-11-22T03:00:00Z", verdict="fail"
    )
    _receipt(
        receipts, "dirty", head=second, judged=repo, finished="2026-11-22T04:00:00Z", dirty="ab" * 8
    )
    _receipt(
        receipts, "moved", head=second, judged=repo, finished="2026-11-22T05:00:00Z", stable=False
    )
    _receipt(
        receipts,
        "other",
        head=_git(repo, "rev-parse", "HEAD"),
        judged=tmp_path / "another-root",
        finished="2026-11-22T06:00:00Z",
    )
    (receipts / "garbage.json").write_text("not json", encoding="utf-8")
    assert check_pytest.last_green_base(repo) == second, (
        "a red, dirty, unstable or foreign-root receipt was taken as the green base"
    )


def test_a_kept_clone_reads_the_receipts_of_the_checkout_its_toolchain_links_to(tmp_path):
    live = tmp_path / "live"
    (live / ".ci" / "cache" / "toolchain").mkdir(parents=True)
    clone = tmp_path / "clone"
    _init(clone)
    (clone / "a.txt").write_text("1\n", encoding="utf-8")
    green = _commit(clone, "green")
    (clone / "a.txt").write_text("2\n", encoding="utf-8")
    _commit(clone, "next")
    (clone / ".ci" / "cache").mkdir(parents=True)
    os.symlink(live / ".ci" / "cache" / "toolchain", clone / ".ci" / "cache" / "toolchain")
    _receipt(
        live / ".ci" / "cache" / "receipts",
        "tree",
        head=green,
        judged=clone,
        finished="2026-11-22T01:00:00Z",
    )
    assert check_pytest.last_green_base(clone) == green, (
        "the clone did not find the receipts its live checkout keeps"
    )
