"""The export half of the destructive-migration guard (agent/plans/PLAN-d1-recovery-readiness.md Design 5, box DR2).

A pending migration carrying `-- destructive-ok:` is admitted only with an export of that database taken in this
run after the bookmark, sealed to at least two recipients and uploaded. Before DR2 such a migration was admitted
with nothing (the red-first test below).
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from rediacc_ci.deploy import migration_guard as mg

if TYPE_CHECKING:
    import pathlib

DESTRUCTIVE = "-- destructive-ok: drops the retired slots table on purpose\nDROP TABLE old_slots;\n"
PLAIN = "CREATE TABLE t (id INTEGER);\n"


def _dir(tmp_path: pathlib.Path) -> pathlib.Path:
    d = tmp_path / "migrations"
    d.mkdir()
    (d / "0001_init.sql").write_text(PLAIN)
    (d / "0002_drop.sql").write_text(DESTRUCTIVE)
    return d


def _record(**over: object) -> dict:
    rec = {
        "database": "account-eu",
        "bookmark": "bm-1",
        "object_key": "account-eu/2026-12-18T12-00-00Z.rdx",
        "sha256": "ab" * 32,
        "recipients": ["45cffceab73d867f", "0123456789abcdef"],
        "uploaded": True,
    }
    rec.update(over)
    return rec


def test_destructive_pending_lists_only_unapplied_destructive_migrations(
    tmp_path: pathlib.Path,
) -> None:
    d = _dir(tmp_path)
    assert mg.destructive_pending(d, set()) == ["0002_drop.sql"]
    assert mg.destructive_pending(d, {"0002_drop"}) == []


def test_a_destructive_pending_migration_with_no_export_is_refused(tmp_path: pathlib.Path) -> None:
    d = _dir(tmp_path)
    # Before DR2 the box-only guard admitted this tree: no `requires:` header, so nothing was guarded.
    assert mg.judge(tmp_path, d, set, target="account-eu").refuse is False
    v = mg.judge_export(
        d,
        lambda: {"0001_init"},
        target="account-eu",
        database="account-eu",
        bookmark="bm-1",
        record=None,
    )
    assert v.refuse is True
    assert any("0002_drop.sql" in line and "export" in line for line in v.lines)


def test_a_recorded_export_admits(tmp_path: pathlib.Path) -> None:
    d = _dir(tmp_path)
    v = mg.judge_export(
        d, set, target="account-eu", database="account-eu", bookmark="bm-1", record=_record()
    )
    assert v.refuse is False
    assert any("admitted" in line for line in v.lines)


def test_no_destructive_pending_reads_nothing_and_says_nothing(tmp_path: pathlib.Path) -> None:
    d = tmp_path / "m"
    d.mkdir()
    (d / "0001_init.sql").write_text(PLAIN)

    def never() -> set[str]:
        raise AssertionError("applied set read with no destructive migration")

    v = mg.judge_export(d, never, target="t", database="account-eu", bookmark="bm-1", record=None)
    assert (v.refuse, v.lines) == (False, [])


def test_export_problems_name_every_gap() -> None:
    assert mg.export_problems(_record(), database="account-eu", bookmark="bm-1") == []
    cases = {
        "another database": _record(database="account-us"),
        "bookmark": _record(bookmark="bm-0"),
        "not uploaded": _record(uploaded=False),
        "object key": _record(object_key=""),
        "sha256": _record(sha256="nope"),
        "recipients": _record(recipients=["45cffceab73d867f"]),
    }
    for word, rec in cases.items():
        problems = mg.export_problems(rec, database="account-eu", bookmark="bm-1")
        assert any(word in p for p in problems), (word, problems)


def test_an_unreadable_applied_set_refuses(tmp_path: pathlib.Path) -> None:
    d = _dir(tmp_path)

    def unknown() -> set[str]:
        raise mg.AppliedUnknownError("no Cloudflare credentials")

    v = mg.judge_export(
        d, unknown, target="t", database="account-eu", bookmark="bm-1", record=_record()
    )
    assert v.refuse is True


def test_bench_only_warns(tmp_path: pathlib.Path) -> None:
    d = _dir(tmp_path)
    v = mg.judge_export(
        d, set, target="t", database="account-eu", bookmark="bm-1", record=None, bench=True
    )
    assert v.refuse is False
    assert v.lines
    assert v.lines[0].startswith("! ")
