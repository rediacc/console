"""`scripts/dev/red_jobs.py`: a red GitHub job is recorded once, needs a mark, and is proven fixed only by a later pass."""

from __future__ import annotations

import importlib.util

import pytest

from rediacc_ci import paths

_SPEC = importlib.util.spec_from_file_location(
    "red_jobs", paths.from_root("scripts", "dev", "red_jobs.py")
)
assert _SPEC is not None
assert _SPEC.loader is not None
red_jobs = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(red_jobs)

AT = "2026-01-01T00:00Z"
FIX = "a" * 10


def job(job_id, name, conclusion):
    return {"job_id": job_id, "name": name, "conclusion": conclusion}


def take(jobs, rows, run="2", holds=lambda _fix: True):
    return rows + red_jobs.collected(jobs, {}, red_jobs.state(rows), run, "b" * 40, holds, AT)


def red(rows=()):
    return take([job(1, "Unit", "failure")], list(rows), run="1")


def fixed(rows):
    return [*rows, red_jobs.mark_row("1", "fixed", "the test needs a folder", FIX, None, None, AT)]


def test_only_failed_jobs_are_recorded_and_only_once():
    rows = take(
        [
            job(1, "Unit", "failure"),
            job(2, "Lint", "cancelled"),
            job(3, "Build", "success"),
            job(4, "Slow", "timed_out"),
        ],
        [],
    )
    assert [r["job"] for r in rows] == ["1", "4"]
    assert take([job(1, "Unit", "failure"), job(4, "Slow", "timed_out")], rows) == rows


def test_a_recorded_job_has_no_mark_until_it_gets_one():
    assert red_jobs.state(red())["1"]["mark"] is None
    assert red_jobs.state(fixed(red()))["1"]["mark"] == "fixed"


def test_a_later_pass_with_the_fix_proves_it():
    rows = take([job(9, "Unit", "success")], fixed(red()))
    assert red_jobs.state(rows)["1"]["proven"] == "passed in run 2"


def test_a_pass_without_the_fix_or_in_the_same_run_proves_nothing():
    rows = fixed(red())
    assert take([job(9, "Unit", "success")], rows, holds=lambda _fix: False) == rows
    assert take([job(9, "Unit", "success")], rows, run="1") == rows


def test_a_cancelled_job_proves_nothing():
    rows = fixed(red())
    assert take([job(9, "Unit", "cancelled")], rows) == rows


def test_red_again_after_its_fix_is_a_new_red_without_a_mark():
    again = red_jobs.state(take([job(9, "Unit", "failure")], fixed(red())))["9"]
    assert again["again"] == "1"
    assert again["mark"] is None


def test_a_new_mark_takes_an_old_proof_back():
    rows = take([job(9, "Unit", "success")], fixed(red()))
    rows.append(
        red_jobs.mark_row("1", "open", "it was another cause after all", None, None, None, AT)
    )
    assert red_jobs.state(rows)["1"]["proven"] is None


@pytest.mark.parametrize(
    ("mark", "cause", "fix"),
    [
        ("fixed", "a cause long enough", None),
        ("open", "a cause long enough", FIX),
        ("fixed", "short", FIX),
        ("done", "a cause long enough", None),
    ],
)
def test_a_mark_that_claims_more_than_it_names_is_refused(mark, cause, fix):
    with pytest.raises(ValueError, match=r"mark|cause|fix"):
        red_jobs.mark_row("1", mark, cause, fix, None, None, AT)


def test_check_is_red_only_while_a_mark_is_missing(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(red_jobs, "LEDGER", tmp_path / "reds.jsonl")
    assert red_jobs.main(["check"]) == 0
    red_jobs.append(red())
    assert red_jobs.main(["check"]) == 1
    assert "NO MARK" in capsys.readouterr().out
    assert (
        red_jobs.main(
            [
                "mark",
                "1",
                "outside",
                "--cause",
                "a vendor was down that hour",
                "--not-here",
                "needs another processor",
            ]
        )
        == 0
    )
    assert red_jobs.main(["check"]) == 0


def test_a_broken_line_stops_the_reader(tmp_path):
    ledger = tmp_path / "reds.jsonl"
    ledger.write_text("[]\n", encoding="utf-8")
    with pytest.raises(ValueError, match="no JSON object"):
        red_jobs.read(ledger)
