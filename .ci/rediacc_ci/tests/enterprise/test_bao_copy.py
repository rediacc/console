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


def test_dry_run_with_overwrite_reports_a_differing_key_as_replaced_not_left_alone() -> None:
    path = "enterprise/%s/ACCOUNT_JWT_SECRET" % A
    kv = FakeKv({path: "newer"})
    plain = "\n".join(bao_copy.copy(ROWS, PROJECT, kv.store(), write=False).lines(False))
    assert "left alone" in plain
    assert "will be replaced" not in plain
    got = bao_copy.copy(ROWS, PROJECT, kv.store(), write=False, overwrite=True)
    text = "\n".join(got.lines(False))
    assert kv.rows[path] == "newer"
    assert "will be replaced by --write" in text
    assert "left alone" not in text
    assert A + "_ACCOUNT_JWT_SECRET" in text
    assert "newer" not in text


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
        ["--project", PROJECT, "--write"],
        rows=lambda _admin: ROWS,
        store_for=lambda _base: kv.store(),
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
        rows=lambda _admin: rows,
        store_for=lambda _base: FakeKv().store(),
    )
    out, err = capsys.readouterr()
    assert rc == 1
    assert "more than once" in err
    assert SENTINEL not in out + err


MAP = {
    "secrets": {
        "RELEASE_ONE": "ci/release/RELEASE_ONE",
        "PR_ONE": "ci/pr-safe/PR_ONE",
        "ENTERPRISE_LOOKUP_PEPPER": "enterprise/_shared/ENTERPRISE_LOOKUP_PEPPER",
    }
}
RELEASE_ROWS = [
    row("RELEASE_ONE", SENTINEL + "r1"),
    row("PR_ONE", SENTINEL + "p1"),
    row("ENTERPRISE_LOOKUP_PEPPER", SENTINEL + "e1"),
    row("NOT_IN_MAP", SENTINEL + "u1"),
    row("__PARKED", SENTINEL + "x1"),
    row("RELEASE_ONE_ELSEWHERE", SENTINEL + "o1", project=OTHER_PROJECT),
]


def put_into(kv: FakeKv):
    def put(path: str, value: str) -> None:
        kv.write(path, value)

    return put


def test_map_target_writes_each_class_and_names_the_unmapped() -> None:
    kv = FakeKv()
    got = bao_copy.copy_paths(
        RELEASE_ROWS, PROJECT, bao_copy.map_path_of(MAP), kv.read, put_into(kv), write=True
    )
    assert kv.rows == {
        "ci/release/RELEASE_ONE": SENTINEL + "r1",
        "ci/pr-safe/PR_ONE": SENTINEL + "p1",
        "enterprise/_shared/ENTERPRISE_LOOKUP_PEPPER": SENTINEL + "e1",
    }
    assert got.classes() == {"ci/release": 1, "ci/pr-safe": 1, "enterprise/_shared": 1}
    assert got.counts() == {bao_copy.WRITTEN: 3}
    assert got.unmapped == ["NOT_IN_MAP"]
    assert got.parked == ["__PARKED"]
    text = "\n".join(got.lines(True, "map"))
    assert "unmapped, not copied: NOT_IN_MAP" in text
    assert SENTINEL not in text


def test_map_target_leaves_a_differing_path_alone_and_dry_run_writes_nothing() -> None:
    kv = FakeKv({"ci/release/RELEASE_ONE": "newer"})
    got = bao_copy.copy_paths(
        RELEASE_ROWS, PROJECT, bao_copy.map_path_of(MAP), kv.read, put_into(kv), write=False
    )
    assert kv.writes == []
    assert got.statuses["RELEASE_ONE"] == bao_copy.DIFFERS
    got = bao_copy.copy_paths(
        RELEASE_ROWS, PROJECT, bao_copy.map_path_of(MAP), kv.read, put_into(kv), write=True
    )
    assert kv.rows["ci/release/RELEASE_ONE"] == "newer"
    assert got.counts() == {bao_copy.DIFFERS: 1, bao_copy.WRITTEN: 2}


def test_map_target_dry_run_with_overwrite_reports_replacement_not_left_alone() -> None:
    kv = FakeKv({"ci/release/RELEASE_ONE": "newer"})
    args = (RELEASE_ROWS, PROJECT, bao_copy.map_path_of(MAP), kv.read, put_into(kv))
    plain = "\n".join(bao_copy.copy_paths(*args, write=False).lines(False, "map"))
    assert "left alone" in plain
    got = bao_copy.copy_paths(*args, write=False, overwrite=True)
    text = "\n".join(got.lines(False, "map"))
    assert kv.rows["ci/release/RELEASE_ONE"] == "newer"
    assert "will be replaced by --write" in text
    assert "left alone" not in text


def test_admin_target_writes_under_the_admin_mount() -> None:
    kv = FakeKv()
    rows = [row("CF_ROTATION_TOKEN", SENTINEL + "a1")]
    got = bao_copy.copy_paths(
        rows, PROJECT, bao_copy.admin_path_of, kv.read, put_into(kv), write=True
    )
    assert kv.rows == {"admin/CF_ROTATION_TOKEN": SENTINEL + "a1"}
    assert got.counts() == {bao_copy.WRITTEN: 1}


def test_copy_paths_refuses_a_duplicate_and_a_bad_read_back() -> None:
    kv = FakeKv()
    rows = [*RELEASE_ROWS, row("PR_ONE", SENTINEL + "p2")]
    with pytest.raises(bao_copy.CopyError) as got:
        bao_copy.copy_paths(
            rows, PROJECT, bao_copy.map_path_of(MAP), kv.read, put_into(kv), write=True
        )
    assert kv.writes == []
    assert SENTINEL not in str(got.value)
    bad = FakeKv(corrupt=True)
    with pytest.raises(bao_copy.CopyError) as got:
        bao_copy.copy_paths(
            RELEASE_ROWS, PROJECT, bao_copy.map_path_of(MAP), bad.read, put_into(bad), write=True
        )
    assert "read-back mismatch" in str(got.value)
    assert SENTINEL not in str(got.value)


def test_main_map_target_lists_under_the_admin_token(capsys: pytest.CaptureFixture[str]) -> None:
    kv = FakeKv()
    asked: list[bool] = []

    def rows(admin: bool) -> list[dict]:
        asked.append(admin)
        return RELEASE_ROWS

    rc = bao_copy.main(
        ["--project", PROJECT, "--target", "map", "--write"],
        rows=rows,
        bao=lambda: (MAP, kv.read, put_into(kv)),
    )
    out, err = capsys.readouterr()
    assert rc == 0
    assert asked == [True]
    assert "3 mapped name(s), 1 unmapped, 1 parked" in out
    assert SENTINEL not in out + err


def test_copy_paths_refuses_two_names_on_one_path_before_any_write() -> None:
    kv = FakeKv()
    rows = [row("ONE", SENTINEL + "1"), row("TWO", SENTINEL + "2")]
    with pytest.raises(bao_copy.CopyError) as got:
        bao_copy.copy_paths(
            rows,
            PROJECT,
            lambda _name: "ci/release/SAME",
            kv.read,
            put_into(kv),
            write=True,
        )
    assert "ONE and TWO map to the same path ci/release/SAME" in str(got.value)
    assert kv.writes == []
    assert SENTINEL not in str(got.value)


@pytest.mark.parametrize(
    "dup",
    [
        row("__PARKED", SENTINEL + "q"),
        row("NOT_IN_MAP", SENTINEL + "q"),
        row("EMPTY_ONE", ""),
    ],
)
def test_copy_paths_refuses_a_duplicate_in_every_branch(dup: dict) -> None:
    kv = FakeKv()
    rows = [*RELEASE_ROWS, row("EMPTY_ONE", ""), dup]
    with pytest.raises(bao_copy.CopyError, match="more than once"):
        bao_copy.copy_paths(
            rows, PROJECT, bao_copy.map_path_of(MAP), kv.read, put_into(kv), write=True
        )
    assert kv.writes == []


def test_main_admin_target_lists_under_the_admin_token_and_writes_admin_paths(
    capsys: pytest.CaptureFixture[str],
) -> None:
    kv = FakeKv()
    asked: list[bool] = []

    def rows(admin: bool) -> list[dict]:
        asked.append(admin)
        return [row("CF_ROTATION_TOKEN", SENTINEL + "a1")]

    rc = bao_copy.main(
        ["--project", PROJECT, "--target", "admin", "--write"],
        rows=rows,
        bao=lambda: ({}, kv.read, put_into(kv)),
    )
    out, err = capsys.readouterr()
    assert rc == 0
    assert asked == [True]
    assert kv.rows == {"admin/CF_ROTATION_TOKEN": SENTINEL + "a1"}
    assert "admin/: 1" in out
    assert SENTINEL not in out + err


def test_copy_paths_two_keyless_rows_are_unmapped_not_a_duplicate() -> None:
    kv = FakeKv()
    rows = [*RELEASE_ROWS, row("", SENTINEL + "a"), row("", SENTINEL + "b")]
    got = bao_copy.copy_paths(
        rows, PROJECT, bao_copy.map_path_of(MAP), kv.read, put_into(kv), write=False
    )
    assert got.unmapped.count("") == 2
