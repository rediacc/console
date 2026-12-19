"""`lease_dirty.unwaived`: a finished lease's dirty path is waived when its content equals the live tip's (or, with `history=True`, appears in that path's history on the live branch); anything else keeps the tree (working-tree design section 1)."""

from __future__ import annotations

import os
import subprocess
from typing import TYPE_CHECKING

from rediacc_ci.dev import lease_dirty

if TYPE_CHECKING:
    import pathlib

    import pytest


def _git(cwd: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(cwd), "-c", "user.email=t@example.com", "-c", "user.name=t", *args],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def _commit(repo: pathlib.Path, name: str, text: str) -> str:
    path = repo / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    _git(repo, "add", name)
    _git(repo, "commit", "-q", "-m", name)
    return _git(repo, "rev-parse", "HEAD")


def _rows(tree: pathlib.Path) -> list[str]:
    """The rows `worktree_lease._dirty_rows` reads, in the same spelling."""
    text = _git(
        tree, "status", "--porcelain=v2", "--untracked-files=all", "--ignore-submodules=none"
    )
    return [row for row in text.splitlines() if row]


def _world(tmp_path: pathlib.Path) -> tuple[pathlib.Path, pathlib.Path]:
    """A main checkout with `f` at v1, and a lease tree cut there; the main checkout then moves `f` to v2 and v3."""
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q")
    _commit(main, "f", "v1\n")
    _commit(main, "g", "g1\n")
    lease = tmp_path / "lease"
    _git(main, "worktree", "add", "-q", "--detach", str(lease), "HEAD")
    _commit(main, "f", "v2\n")
    _commit(main, "f", "v3\n")
    return main, lease


def _tip(main: pathlib.Path) -> str:
    return _git(main, "rev-parse", "HEAD")


def test_a_path_equal_to_the_live_tip_is_waived(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    (lease / "f").write_text("v3\n")
    rows = _rows(lease)
    assert len(rows) == 1
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == []


def test_a_path_equal_only_to_an_older_version_is_kept(tmp_path: pathlib.Path) -> None:
    """#0231fb7f: v2 is in `f`'s history but the tip holds v3, so restoring v2 is an edit the tip lacks and keeps the row."""
    main, lease = _world(tmp_path)
    (lease / "f").write_text("v2\n")
    rows = _rows(lease)
    assert len(rows) == 1
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_a_path_from_the_live_history_is_waived_with_history(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    (lease / "f").write_text("v2\n")
    assert lease_dirty.unwaived(lease, _rows(lease), _tip(main), history=True) == []


def test_a_differing_path_is_kept(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    (lease / "f").write_text("the writer's own work\n")
    rows = _rows(lease)
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_only_the_unknown_row_of_several_is_kept(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    (lease / "f").write_text("v3\n")
    (lease / "g").write_text("unknown\n")
    kept = lease_dirty.unwaived(lease, _rows(lease), _tip(main))
    assert len(kept) == 1
    assert kept[0].endswith(" g")


def test_an_untracked_path_landed_on_the_live_branch_is_waived(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    _commit(main, "new/h", "h\n")
    (lease / "new").mkdir()
    (lease / "new" / "h").write_text("h\n")
    rows = _rows(lease)
    assert rows == ["? new/h"]
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == []


def test_an_untracked_path_the_live_branch_never_held_is_kept(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    (lease / "stray").write_text("x\n")
    rows = _rows(lease)
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_a_staged_blob_the_branch_never_held_keeps_the_row(tmp_path: pathlib.Path) -> None:
    """The worktree matches the tip, but the index holds content found nowhere else."""
    main, lease = _world(tmp_path)
    (lease / "f").write_text("staged only\n")
    _git(lease, "add", "f")
    (lease / "f").write_text("v3\n")
    rows = _rows(lease)
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_a_deleted_path_the_tip_also_lacks_is_waived(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    _git(main, "rm", "-q", "g")
    _git(main, "commit", "-q", "-m", "drop g")
    (lease / "g").unlink()
    assert lease_dirty.unwaived(lease, _rows(lease), _tip(main)) == []


def test_a_deleted_path_the_tip_still_holds_is_kept(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    (lease / "g").unlink()
    rows = _rows(lease)
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_a_flag_row_an_unmerged_row_and_a_quoted_path_are_kept(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    rows = [
        "flag f",
        "u UU N... 100644 100644 100644 100644 %s %s %s f" % ("0" * 40, "0" * 40, "0" * 40),
        '? "odd\\tname"',
    ]
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_a_symlink_equal_to_the_tip_is_waived(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    os.symlink("f", main / "link")
    _git(main, "add", "link")
    _git(main, "commit", "-q", "-m", "link")
    os.symlink("f", lease / "link")
    assert lease_dirty.unwaived(lease, _rows(lease), _tip(main)) == []
    os.unlink(lease / "link")
    os.symlink("g", lease / "link")
    rows = _rows(lease)
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_no_live_tip_waives_nothing(tmp_path: pathlib.Path) -> None:
    _main, lease = _world(tmp_path)
    (lease / "f").write_text("v3\n")
    rows = _rows(lease)
    assert lease_dirty.unwaived(lease, rows, "") == rows


def test_a_glob_character_path_borrows_no_other_path_history(tmp_path: pathlib.Path) -> None:
    """`f*` is a literal name: `f`'s history (v1, v2, v3) is not this path's, so an untracked `f*` holding v2 is kept even with `history=True`."""
    main, lease = _world(tmp_path)
    (lease / "f*").write_text("v2\n")
    rows = _rows(lease)
    assert rows == ["? f*"]
    assert lease_dirty.unwaived(lease, rows, _tip(main), history=True) == rows


def test_a_tip_path_git_cannot_read_keeps_a_deleted_row(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A failed read of `tip:g` is no proof the tip lacks `g`, so a deletion of `g` stays kept."""
    main, lease = _world(tmp_path)
    tip = _tip(main)
    (lease / "g").unlink()
    rows = _rows(lease)
    real = lease_dirty._git
    spec = "%s:g" % tip

    def failing(tree: object, *args: str, data: bytes | None = None) -> str | None:
        if any(spec in arg for arg in args) or (data is not None and spec.encode() in data):
            return None
        return real(tree, *args, data=data)

    monkeypatch.setattr(lease_dirty, "_git", failing)
    assert lease_dirty.unwaived(lease, rows, tip) == rows


def test_a_tip_git_cannot_resolve_waives_nothing(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    (lease / "f").write_text("v3\n")
    rows = _rows(lease)
    assert lease_dirty.unwaived(lease, rows, "e" * 40) == rows
    assert lease_dirty.unwaived(lease, rows, "no-such-ref") == rows
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == []


def test_a_rename_row_is_kept(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    _git(lease, "mv", "g", "h")
    rows = [row for row in _rows(lease) if row.startswith("2 ")]
    assert len(rows) == 1, _rows(lease)
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_a_submodule_row_is_kept(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    sha = _git(main, "rev-parse", "HEAD")
    # `f` is a plain file the tip holds byte for byte, so only the `SC..` guard in `_states` keeps this row.
    rows = ["1 .M SC.. 160000 160000 160000 %s %s f" % (sha, sha)]
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows
    assert lease_dirty.unwaived(lease, _rows(lease), _tip(main)) == []


def test_a_type_change_row_is_kept(tmp_path: pathlib.Path) -> None:
    """The tip holds `link` as a symlink to `f`; a regular file whose bytes are `f` has the same blob but is another state."""
    main, lease = _world(tmp_path)
    os.symlink("f", main / "link")
    _git(main, "add", "link")
    _git(main, "commit", "-q", "-m", "link")
    _git(lease, "checkout", "-q", "--detach", _tip(main))
    os.unlink(lease / "link")
    (lease / "link").write_text("f")
    rows = _rows(lease)
    assert len(rows) == 1, rows
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_a_mode_only_change_is_kept(tmp_path: pathlib.Path) -> None:
    """An executable bit the live branch never held is lost by a removal, though the blob is the tip's."""
    main, lease = _world(tmp_path)
    _git(lease, "checkout", "-q", "--detach", _tip(main))
    os.chmod(lease / "f", 0o700)
    rows = _rows(lease)
    assert len(rows) == 1, rows
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_an_untracked_executable_the_tip_holds_plain_is_kept(tmp_path: pathlib.Path) -> None:
    main, lease = _world(tmp_path)
    _commit(main, "new/h", "h\n")
    (lease / "new").mkdir()
    (lease / "new" / "h").write_text("h\n")
    os.chmod(lease / "new" / "h", 0o700)
    rows = _rows(lease)
    assert lease_dirty.unwaived(lease, rows, _tip(main)) == rows


def test_hook_record_names_only_untracked_review_and_ledger_paths() -> None:
    assert lease_dirty.hook_record("? agent/reviews/1121-1/x.md")
    assert lease_dirty.hook_record("? agent/ledgers/review-security.jsonl")
    assert not lease_dirty.hook_record("? agent/notes.md")
    assert not lease_dirty.hook_record("1 .M N... 100644 100644 100644 a b agent/ledgers/x.jsonl")
