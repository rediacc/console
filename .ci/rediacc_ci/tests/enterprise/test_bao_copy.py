"""enterprise.bao_copy over fakes: the Bitwarden listing is a literal and OpenBao a recording dict, so nothing reaches either live store."""

from __future__ import annotations

import pytest

from rediacc_ci.enterprise import bao_copy, secrets

PROJECT = "8dced6da-0000-0000-0000-000000000000"
OTHER_PROJECT = "11111111-0000-0000-0000-000000000000"
A = "c0123456789abcdef"
B = "cfedcba9876543210"
SENTINEL = "sentinel-value-never-printed"


class FakeKv:
    def __init__(self, rows: dict[str, str] | None = None, corrupt: bool = False) -> None:
        self.rows = dict(rows or {})
        self.writes: list[str] = []
        self.corrupt = corrupt

    def read(self, path: str) -> str | None:
        return self.rows.get(path)

    def write(self, path: str, value: str) -> str | None:
        self.writes.append(path)
        self.rows[path] = value + "x" if self.corrupt else value
        return None

    def store(self) -> secrets.BaoStore:
        return secrets.BaoStore("enterprise", read=self.read, write=self.write)


def row(key: str, value: str, project: str = PROJECT) -> dict:
    return {"key": key, "value": value, "projectId": project}


ROWS = [
    row(A + "_ACCOUNT_JWT_SECRET", SENTINEL + "1"),
    row(A + "_ACCOUNT_SERVER_API_KEY", SENTINEL + "2"),
    row(B + "_ACCOUNT_JWT_SECRET", SENTINEL + "3"),
    row(B + "_OTHER", SENTINEL + "4", project=OTHER_PROJECT),
    row("SHARED_NAME", SENTINEL + "5"),
    row(B + "_EMPTY", ""),
]


def test_dry_run_writes_nothing_and_counts_companies() -> None:
    kv = FakeKv()
    result = bao_copy.copy(ROWS, PROJECT, kv.store(), write=False)
    assert kv.writes == []
    assert result.companies() == {A: 2, B: 1}
    assert result.counts() == {bao_copy.ABSENT: 3}
    assert result.skipped_names == ["SHARED_NAME"]
    assert result.empty == [B + "_EMPTY"]


def test_write_lands_at_bao_paths_and_reads_back() -> None:
    kv = FakeKv()
    result = bao_copy.copy(ROWS, PROJECT, kv.store(), write=True)
    assert kv.rows == {
        "enterprise/%s/ACCOUNT_JWT_SECRET" % A: SENTINEL + "1",
        "enterprise/%s/ACCOUNT_SERVER_API_KEY" % A: SENTINEL + "2",
        "enterprise/%s/ACCOUNT_JWT_SECRET" % B: SENTINEL + "3",
    }
    assert result.counts() == {bao_copy.WRITTEN: 3}


def test_rerun_is_idempotent() -> None:
    kv = FakeKv()
    bao_copy.copy(ROWS, PROJECT, kv.store(), write=True)
    kv.writes.clear()
    result = bao_copy.copy(ROWS, PROJECT, kv.store(), write=True)
    assert kv.writes == []
    assert result.counts() == {bao_copy.SAME: 3}


def test_a_differing_value_is_left_alone_unless_overwrite() -> None:
    path = "enterprise/%s/ACCOUNT_JWT_SECRET" % A
    kv = FakeKv({path: "newer"})
    result = bao_copy.copy(ROWS, PROJECT, kv.store(), write=True)
    assert kv.rows[path] == "newer"
    assert result.statuses[A + "_ACCOUNT_JWT_SECRET"] == bao_copy.DIFFERS
    result = bao_copy.copy(ROWS, PROJECT, kv.store(), write=True, overwrite=True)
    assert kv.rows[path] == SENTINEL + "1"
    assert result.statuses[A + "_ACCOUNT_JWT_SECRET"] == bao_copy.OVERWRITTEN


def test_a_duplicate_name_is_refused_before_any_write() -> None:
    kv = FakeKv()
    rows = [*ROWS, row(A + "_ACCOUNT_JWT_SECRET", SENTINEL + "9")]
    with pytest.raises(bao_copy.CopyError) as got:
        bao_copy.copy(rows, PROJECT, kv.store(), write=True)
    assert kv.writes == []
    assert SENTINEL not in str(got.value)


def test_a_read_back_mismatch_is_refused_without_the_value() -> None:
    kv = FakeKv(corrupt=True)
    with pytest.raises(bao_copy.CopyError) as got:
        bao_copy.copy(ROWS, PROJECT, kv.store(), write=True)
    assert "read-back mismatch" in str(got.value)
    assert SENTINEL not in str(got.value)


def test_no_project_id_is_refused() -> None:
    with pytest.raises(bao_copy.CopyError):
        bao_copy.copy(ROWS, "", FakeKv().store(), write=False)


def test_main_prints_counts_never_values(capsys: pytest.CaptureFixture[str]) -> None:
    kv = FakeKv()
    rc = bao_copy.main(
        ["--project", PROJECT, "--write"], rows=lambda: ROWS, store_for=lambda _base: kv.store()
    )
    out, err = capsys.readouterr()
    assert rc == 0
    assert "2 compan(ies), 3 key(s)" in out
    assert "written: 3" in out
    assert SENTINEL not in out + err


def test_main_refusal_exits_1_without_values(capsys: pytest.CaptureFixture[str]) -> None:
    rows = [*ROWS, row(A + "_ACCOUNT_JWT_SECRET", SENTINEL + "9")]
    rc = bao_copy.main(
        ["--project", PROJECT, "--write"],
        rows=lambda: rows,
        store_for=lambda _base: FakeKv().store(),
    )
    out, err = capsys.readouterr()
    assert rc == 1
    assert "more than once" in err
    assert SENTINEL not in out + err
