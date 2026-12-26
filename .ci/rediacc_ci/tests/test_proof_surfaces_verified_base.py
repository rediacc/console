"""V2 of agent/plans/PLAN-vmcheck-incremental.md, as ruled ASKED:2026-12-07T13:00Z: `surfaces.newest_verified_base` finds the newest admitted VERIFIED receipt from the receipt archives with no commit-distance cap, and a renet cross-cutting file (`tiers.vm.all_areas`) selects every area.

The repositories are real. A branch of 300 and more first-parent commits is written with one `git fast-import`, so a receipt sits past the 200-commit walk the archive lookup replaced. Each rule has a firing case and a silent one beside it.
"""

from __future__ import annotations

import copy
import json
import subprocess
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci.drills import vm_check
from rediacc_ci.proof import surfaces as trig
from rediacc_ci.proof import vm_tier
from rediacc_ci.tests.test_proof_surfaces import ENV, World, _commit, _git, _write

if TYPE_CHECKING:
    import pathlib

# Past the 200 first-parent commits the old walk read, which missed a VERIFIED receipt 271 commits back.
DISTANCE = 300


def _empty_commits(root: pathlib.Path, n: int) -> list[str]:
    """`n` commits on the current branch, each keeping its parent's tree, written by one `git fast-import`; their shas, oldest first."""
    branch = _git(root, "symbolic-ref", "HEAD")
    parent = _git(root, "rev-parse", "HEAD")
    lines: list[str] = []
    for i in range(n):
        msg = f"e{i}\n"
        lines.append(f"commit {branch}\nmark :{i + 1}\n")
        lines.append(f"committer t <t@example.invalid> {1_700_000_000 + i} +0000\n")
        lines.append(f"data {len(msg.encode())}\n{msg}\n")
        lines.append(f"from {parent if i == 0 else f':{i}'}\n\n")
    subprocess.run(
        ["git", "-C", str(root), "fast-import", "--quiet"],
        input="".join(lines),
        text=True,
        check=True,
        env=ENV,
    )
    return _git(root, "rev-list", "--reverse", f"{parent}..HEAD").split()


def _tree(root: pathlib.Path, commit: str) -> str:
    return _git(root, "rev-parse", f"{commit}^{{tree}}")


def _receipt(folder: pathlib.Path, head: str, tree: str, **over: object) -> pathlib.Path:
    """An archived receipt named for `tree`; `over` replaces any field of the light admit rule."""
    folder.mkdir(parents=True, exist_ok=True)
    doc: dict[str, object] = {
        "schema": vm_tier.SCHEMA,
        "status": vm_tier.VERIFIED,
        "dirty": False,
        "head": head,
        "tree": tree,
    }
    doc.update(over)
    path = folder / f"{tree}.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    return path


def _archive(root: pathlib.Path) -> pathlib.Path:
    return root / trig.VM_RECEIPT_REL


class Asked:
    """An `admitted` predicate that accepts every commit and records what it was asked."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str]] = []

    def __call__(self, commit: str, tree: str) -> bool:
        self.calls.append((commit, tree))
        return True


@pytest.fixture
def world(tmp_path: pathlib.Path) -> World:
    return World(tmp_path / "console")


def _distinct_tree_commit(world: World, rel: str) -> str:
    """A console commit with a tree of its own, so a receipt names it unambiguously."""
    _write(world.root, rel, f"{rel}\n")
    return _commit(world.root, rel)


def _pushed(world: World) -> trig.BaseResolution:
    return trig.BaseResolution("origin/main", "origin/main", world.base)


# ----------------------------------------------------------------------------- control 1: a VERIFIED receipt past the old cap


def test_a_verified_receipt_300_commits_back_is_the_base_and_the_diff_starts_there(
    world: World,
) -> None:
    """Red with the 200-commit cap back in place: the receipt is past it, the lookup answers None and the diff starts at the merge base, so the kube change before the receipt is charged again."""
    world.renet_commit({"pkg/kube/x.go": "package kube\n"})
    world.commit_pointer("kube before the receipt")
    base = _distinct_tree_commit(world, "base.txt")
    _receipt(_archive(world.root), base, _tree(world.root, base))
    _empty_commits(world.root, DISTANCE)
    world.renet_commit({"pkg/license/x.go": "package license\n"})
    world.commit_pointer("license after the receipt")
    distance = int(_git(world.root, "rev-list", "--first-parent", "--count", f"{base}..HEAD"))
    assert distance > DISTANCE

    asked = Asked()
    found = trig.newest_verified_base(trig.make_git(world.root), world.base, asked)
    since = trig.changed_paths(world.root, found[0] if found else world.base, "push")
    assert since.areas == frozenset({"license"})
    assert since.hits == ("private/renet/pkg/license/x.go",)
    assert found == (base, _tree(world.root, base))
    assert asked.calls == [found]
    assert trig.MAP.areas["license"].legs, "the license area names no leg"
    # Silent control: from the merge base the same branch charges both areas.
    assert world.changed().areas == frozenset({"kube", "license"})


def test_vm_check_diffs_from_the_archived_receipt(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    """vm_check.with_verified_base, the one caller, reads this checkout's archive by default and moves the base to the receipt's head."""
    base = _distinct_tree_commit(world, "base.txt")
    _receipt(_archive(world.root), base, _tree(world.root, base))
    _empty_commits(world.root, DISTANCE)
    monkeypatch.setattr(vm_check.receipt_mod, "verified_base_admits", lambda _r, _m: Asked())
    got, verified = vm_check.with_verified_base(
        world.root, trig.make_git(world.root), _pushed(world)
    )
    assert verified == (base, _tree(world.root, base))
    assert got.merge_base == base
    assert got.ref == base


# ----------------------------------------------------------------------------- control 2: the light admit rule


@pytest.mark.parametrize(
    "over",
    [
        {"status": vm_tier.FAILED},
        {"status": vm_tier.NOT_VERIFIED},
        {"dirty": True},
        {"dirty": None},
        {"schema": vm_tier.SCHEMA - 1},
    ],
    ids=["failed", "not-verified", "dirty", "dirty-unknown", "old-schema"],
)
def test_a_receipt_the_admit_rule_refuses_at_that_distance_is_not_used(
    world: World, over: dict[str, object]
) -> None:
    """Red when the clause `over` breaks is dropped from `archived_verified`: the receipt would be offered to a predicate that accepts everything."""
    base = _distinct_tree_commit(world, "base.txt")
    _receipt(_archive(world.root), base, _tree(world.root, base), **over)
    _empty_commits(world.root, DISTANCE)
    asked = Asked()
    assert trig.newest_verified_base(trig.make_git(world.root), world.base, asked) is None
    assert asked.calls == []


def test_the_newest_admitted_receipt_wins_and_a_refused_newer_one_is_passed_over(
    world: World,
) -> None:
    older = _distinct_tree_commit(world, "older.txt")
    _receipt(_archive(world.root), older, _tree(world.root, older))
    _empty_commits(world.root, DISTANCE)
    newer = _distinct_tree_commit(world, "newer.txt")
    _receipt(_archive(world.root), newer, _tree(world.root, newer))
    newest = _distinct_tree_commit(world, "newest.txt")
    _receipt(_archive(world.root), newest, _tree(world.root, newest), status=vm_tier.FAILED)
    git = trig.make_git(world.root)
    asked = Asked()
    assert trig.newest_verified_base(git, world.base, asked) == (newer, _tree(world.root, newer))
    assert asked.calls == [(newer, _tree(world.root, newer))]

    def refuse_newer(commit: str, _tree_name: str) -> bool:
        return commit != newer

    got = trig.newest_verified_base(git, world.base, refuse_newer)
    assert got == (older, _tree(world.root, older))


# ----------------------------------------------------------------------------- control 3: the first-parent line


def test_a_receipt_off_the_first_parent_line_is_refused_and_the_run_falls_back(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Red without `--first-parent`: the side-branch commit is an ancestor of HEAD, so a plain walk would offer it."""
    _git(world.root, "checkout", "-q", "-b", "side")
    side = _distinct_tree_commit(world, "side.txt")
    _git(world.root, "checkout", "-q", "main")
    _empty_commits(world.root, DISTANCE)
    _git(world.root, "merge", "-q", "--no-ff", "-m", "merge side", "side")
    assert _git(world.root, "merge-base", "--is-ancestor", side, "HEAD") == ""
    _receipt(_archive(world.root), side, _tree(world.root, side))

    asked = Asked()
    assert trig.newest_verified_base(trig.make_git(world.root), world.base, asked) is None
    assert asked.calls == []
    monkeypatch.setattr(vm_check.receipt_mod, "verified_base_admits", lambda _r, _m: Asked())
    pushed = _pushed(world)
    got, verified = vm_check.with_verified_base(world.root, trig.make_git(world.root), pushed)
    assert verified is None
    assert got is pushed


def test_a_receipt_of_another_branch_or_of_the_merge_base_is_refused(world: World) -> None:
    _git(world.root, "checkout", "-q", "-b", "other")
    other = _distinct_tree_commit(world, "other.txt")
    _git(world.root, "checkout", "-q", "main")
    _empty_commits(world.root, 3)
    _receipt(_archive(world.root), other, _tree(world.root, other))
    _receipt(_archive(world.root), world.base, _tree(world.root, world.base))
    asked = Asked()
    assert trig.newest_verified_base(trig.make_git(world.root), world.base, asked) is None
    assert asked.calls == []


def test_a_receipt_whose_tree_is_not_its_heads_tree_is_refused(world: World) -> None:
    """Red without the tree check: the file names a tree its head never had."""
    base = _distinct_tree_commit(world, "base.txt")
    other = _distinct_tree_commit(world, "other.txt")
    _receipt(_archive(world.root), base, _tree(world.root, other))
    _empty_commits(world.root, 2)
    asked = Asked()
    assert trig.newest_verified_base(trig.make_git(world.root), world.base, asked) is None
    assert asked.calls == []


def test_a_branch_git_cannot_list_falls_back_to_the_push_base(tmp_path: pathlib.Path) -> None:
    asked = Asked()
    assert trig.newest_verified_base(lambda _args: None, "mb", asked, archives=[tmp_path]) is None
    assert asked.calls == []


def test_one_receipt_in_two_archives_is_asked_once(world: World, tmp_path: pathlib.Path) -> None:
    base = _distinct_tree_commit(world, "base.txt")
    _empty_commits(world.root, 1)
    archives = [tmp_path / "a", tmp_path / "b"]
    for folder in archives:
        _receipt(folder, base, _tree(world.root, base))
    calls: list[str] = []

    def refuse(commit: str, _tree_name: str) -> bool:
        calls.append(commit)
        return False

    git = trig.make_git(world.root)
    assert trig.newest_verified_base(git, world.base, refuse, archives=archives) is None
    assert calls == [base]


# ----------------------------------------------------------------------------- the archive reader


def test_the_reader_skips_unreadable_misnamed_non_object_and_latest_files(
    tmp_path: pathlib.Path,
) -> None:
    folder = tmp_path / "vm-check"
    tree = "a" * 40
    kept = _receipt(folder, "h" * 40, tree)
    (folder / f"{'b' * 40}.json").write_text("{not json", encoding="utf-8")
    (folder / f"{'c' * 40}.json").write_text("[1, 2]", encoding="utf-8")
    _receipt(folder, "h" * 40, "d" * 40).rename(folder / f"{'e' * 40}.json")
    (folder / "receipt.json").write_text(kept.read_text(encoding="utf-8"), encoding="utf-8")
    (folder / "gateway.json").write_text("{}", encoding="utf-8")
    got = trig.archived_verified([folder, tmp_path / "absent"])
    assert got == [trig.ArchivedReceipt("h" * 40, tree, kept)]


def test_a_sha256_named_archive_is_read(tmp_path: pathlib.Path) -> None:
    tree = "f" * 64
    path = _receipt(tmp_path, "h" * 64, tree)
    assert trig.archived_verified([tmp_path]) == [trig.ArchivedReceipt("h" * 64, tree, path)]


def test_the_archives_are_this_checkout_the_main_checkout_and_the_proof_sibling(
    world: World,
) -> None:
    """A linked tree (a lease) reads its own archive, the main checkout's and `<main>-proof`'s; a folder that does not exist is not listed."""
    proof = world.root.with_name(world.root.name + trig.PROOF_SUFFIX)
    _archive(world.root).mkdir(parents=True)
    _archive(proof).mkdir(parents=True)
    linked = world.root.parent / "lease"
    _git(world.root, "worktree", "add", "-q", "--detach", str(linked), "HEAD")
    assert trig.receipt_archives(trig.make_git(linked)) == (
        _archive(world.root).resolve(),
        _archive(proof).resolve(),
    )
    _archive(linked).mkdir(parents=True)
    assert trig.receipt_archives(trig.make_git(linked)) == (
        _archive(linked).resolve(),
        _archive(world.root).resolve(),
        _archive(proof).resolve(),
    )
    assert trig.receipt_archives(trig.make_git(world.root)) == (
        _archive(world.root).resolve(),
        _archive(proof).resolve(),
    )


def test_a_repository_whose_git_dir_is_not_dot_git_reads_only_its_own_archive(
    tmp_path: pathlib.Path,
) -> None:
    root = tmp_path / "sep"
    root.mkdir()
    _git(root, "init", "-q", "--separate-git-dir", str(tmp_path / "store"))
    _archive(root).mkdir(parents=True)
    (tmp_path / "store-proof" / trig.VM_RECEIPT_REL).mkdir(parents=True)
    assert trig.receipt_archives(trig.make_git(root)) == (_archive(root).resolve(),)


def test_a_receipt_only_the_proof_sibling_holds_is_a_candidate_by_default(world: World) -> None:
    """The default archives reach `<main>-proof`, so a proof-tree receipt is offered to the predicate from the main checkout."""
    base = _distinct_tree_commit(world, "base.txt")
    _empty_commits(world.root, DISTANCE)
    proof = world.root.with_name(world.root.name + trig.PROOF_SUFFIX)
    _receipt(_archive(proof), base, _tree(world.root, base))
    asked = Asked()
    found = trig.newest_verified_base(trig.make_git(world.root), world.base, asked)
    assert found == (base, _tree(world.root, base))


# ----------------------------------------------------------------------------- control 5: cross-cutting renet files select every area


@pytest.mark.parametrize(
    "path",
    [
        "private/renet/go.mod",
        "private/renet/go.sum",
        "private/renet/build.sh",
        "private/renet/embed-assets.lock.json",
    ],
)
def test_a_cross_cutting_renet_file_selects_every_area(path: str) -> None:
    """Red without `selects_all_areas` in the tally: the path is in no area's globs and got the base battery alone."""
    changed = trig.changed_from_paths([path])
    assert changed.areas == frozenset(trig.AREAS)
    assert changed.unmapped == ()
    assert changed.sides == frozenset({trig.SIDE_RENET})
    assert trig.selects_all_areas(path)


@pytest.mark.parametrize(
    "path",
    [
        "private/renet/pkg/hub/hub.go",
        "private/renet/scripts/pull-with-retry.sh",
        "private/renet/sub/go.mod",
        "private/renet/go.mod.bak",
    ],
)
def test_a_renet_path_outside_the_cross_cutting_list_selects_no_extra_area(path: str) -> None:
    assert trig.changed_from_paths([path]).areas == frozenset()
    assert not trig.selects_all_areas(path)


def test_a_planted_go_mod_bump_after_the_base_selects_every_area(world: World) -> None:
    base = _distinct_tree_commit(world, "base.txt")
    _empty_commits(world.root, 2)
    world.renet_commit({"go.mod": "module renet\n"})
    world.commit_pointer("go.mod bump")
    assert trig.changed_paths(world.root, base, "push").areas == frozenset(trig.AREAS)


def test_the_live_map_names_the_four_cross_cutting_files() -> None:
    assert trig.MAP.all_areas == (
        "private/renet/go.mod",
        "private/renet/go.sum",
        "private/renet/build.sh",
        "private/renet/embed-assets.lock.json",
    )


def _raw() -> dict[str, Any]:
    return json.loads(trig.MAP_PATH.read_text(encoding="utf-8"))


@pytest.mark.parametrize(
    ("value", "needle"),
    [
        (None, "tiers.vm.all_areas"),
        ([], "tiers.vm.all_areas"),
        (["packages/cli/src/x.ts"], "leaves private/renet/"),
        (["private/renet/Makefile"], "reaches no path of the renet surface"),
    ],
    ids=["missing", "empty", "outside-renet", "outside-the-surface"],
)
def test_a_blind_or_stray_cross_cutting_list_is_a_map_error(
    value: list[str] | None, needle: str
) -> None:
    raw = copy.deepcopy(_raw())
    vm = raw["tiers"]["vm"]
    if value is None:
        del vm["all_areas"]
    else:
        vm["all_areas"] = value
    with pytest.raises(trig.MapError, match=needle):
        trig.parse_map(raw)
