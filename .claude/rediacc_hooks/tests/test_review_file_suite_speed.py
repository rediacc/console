"""The mutant half of `test-block_review_file_shell_write.py` judges a mutant only until one row turns (worklist ff48c0ff).

Each mutant once ran every own row, 14,868 guard runs and about 500 CPU seconds, which passed the 600 s kill timer of check:ci-guard-mutations-hooks under load. The gain is guarded by COUNTING guard runs, since a clock flaps under load; process starts do not measure it, because the suite answers every case in-process.
"""

import importlib.util
import pathlib
import sys

GUARDS = pathlib.Path(__file__).resolve().parents[1] / "guards"

SOURCE = """\
LETTERS = frozenset("ab")


def first(x):
    return x + 1


def second(x):
    if x:
        return x in LETTERS
    return False
"""

CACHED = """\
import functools


@functools.lru_cache
def cached(x):
    return x


def run(x):
    return cached(x)
"""


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _suite(monkeypatch):
    monkeypatch.syspath_prepend(str(GUARDS))
    monkeypatch.delitem(sys.modules, "_hookpath", raising=False)
    return _load("review_suite_under_test", GUARDS / "test-block_review_file_shell_write.py")


def test_a_mutant_costs_one_row_once_a_row_turns(monkeypatch, capsys):
    suite = _suite(monkeypatch)
    shared = suite._shared()
    judged = []
    traced = []

    def turns_at_once(_stem, cases, _runner, **_kwargs):
        judged.append(len(cases))
        return 1

    def no_trace(_stem, cases, _loaded):
        traced.append(len(cases))

    monkeypatch.setattr(shared, "main", lambda _stems: 0)
    monkeypatch.setattr(shared, "run_cases", turns_at_once)
    monkeypatch.setattr(shared, "trace_rows", no_trace, raising=False)
    monkeypatch.setattr(suite, "_shared", lambda: shared)
    assert suite.main() == 0, capsys.readouterr().out
    total = sum(judged)
    assert judged == [1] * len(suite.MUTANTS), "%d guard runs for %d mutants" % (
        total,
        len(suite.MUTANTS),
    )
    assert traced == [len(suite.OWN_CASES)]


def test_a_change_selects_the_rows_that_ran_it_and_everything_when_that_is_unknown(monkeypatch):
    shared = _suite(monkeypatch)._shared()
    # Row 0 ran `first`, row 1 ran the reader of LETTERS, row 2 left `second` early.
    reached = [{5}, {9, 10}, {9, 11}]

    def pick(old):
        return shared.rows_reaching(SOURCE, old, reached)

    assert pick("return x + 1") == [0]
    assert pick("if x:") == [1, 2]
    assert pick('frozenset("ab")') == [1]
    assert pick("def second(x):") is None
    assert shared.rows_reaching(SOURCE, "return x + 1", None) is None


def test_the_rows_that_ran_the_change_go_first_and_the_rest_only_when_none_turns(monkeypatch):
    shared = _suite(monkeypatch)._shared()
    rows = ["long", "other", "short"]
    reached = [{9, 10, 11}, {5}, {9, 11}]
    judged = []

    def turns_on(wanted):
        def run(_stem, cases, _runner, **_kwargs):
            judged.extend(cases)
            return int(cases == [wanted])

        return run

    for wanted, order in (
        ("short", ["short"]),
        ("long", ["short", "long"]),
        ("other", ["short", "long", "other"]),
        ("none", ["short", "long", "other"]),
    ):
        judged.clear()
        monkeypatch.setattr(shared, "run_cases", turns_on(wanted))
        assert shared.turns_a_row("x", rows, None, SOURCE, "if x:", reached) is (wanted != "none")
        assert judged == order


def test_the_trace_records_each_row_apart_and_a_cached_answer_does_not_hide_one(monkeypatch):
    shared = _suite(monkeypatch)._shared()
    namespace = {"__name__": "traced", "__file__": "traced.py"}
    exec(compile(CACHED, "traced.py", "exec"), namespace)

    def run(_stem, cases, runner, **_kwargs):
        runner(cases[0])
        return 0

    monkeypatch.setattr(shared, "run_cases", run)
    assert shared.trace_rows("x", [1, 1], (namespace, namespace["run"])) == [{6, 10}, {6, 10}]
