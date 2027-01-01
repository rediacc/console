"""`rediacc_ci.drills.backup_check_trigger`: the backup path tables, the receipt schema, the admission rule and the git-level `check` command (box J4 and J10 of agent/plans/PLAN-backup-program.md).

Fixture repositories are real: a console repo with `private/renet` and `private/account` gitlinks over real nested repos. One test reads the live tree, and only to prove every path-table entry still matches a tracked file (an entry matching nothing is a trigger that can never fire).
"""

from __future__ import annotations

import fnmatch
import json
import pathlib
import shutil
import subprocess
import sys
import types
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci.drills import backup, backup_onprem
from rediacc_ci.drills import backup_check_trigger as bct

if TYPE_CHECKING:
    from collections.abc import Sequence

REPO = pathlib.Path(__file__).resolve().parents[3]
ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
    "PATH": "/usr/bin:/bin:/usr/local/bin",
    "HOME": "/nonexistent",
}
CONSOLE_FILE = "packages/cli/src/services/backup/backup-schedule.ts"
RENET_FILE = "pkg/chunkstore/store.go"


def _git(cwd: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(cwd), *args], capture_output=True, text=True, check=True, env=ENV
    ).stdout.strip()


def _write(root: pathlib.Path, rel: str, text: str) -> None:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


class World:
    """A console repo on `main` with both submodules as nested repos and their gitlinks recorded by hand; `refs/remotes/origin/main` is the seed."""

    def __init__(self, root: pathlib.Path) -> None:
        self.root = root
        root.mkdir()
        _git(root, "init", "-q", "-b", "main")
        _write(root, ".gitignore", ".ci/cache/\n")
        _write(root, "README.md", "x\n")
        _write(root, CONSOLE_FILE, "export const a = 1;\n")
        self.subs = {}
        for sub, seed in (
            (bct.RENET_SUBMODULE, "cmd/renet/other.go"),
            (bct.ACCOUNT_SUBMODULE, "src/index.ts"),
        ):
            path = root / sub
            path.mkdir(parents=True)
            _git(path, "init", "-q", "-b", "main")
            _write(path, seed, "x\n")
            _git(path, "add", "-A")
            _git(path, "commit", "-q", "-m", "seed")
            self.subs[sub] = path
        self.seed = self.commit("seed")
        _git(root, "update-ref", "refs/remotes/origin/main", self.seed)

    def sub_commit(self, sub: str, files: dict[str, str]) -> str:
        path = self.subs[sub]
        for rel, text in files.items():
            _write(path, rel, text)
        _git(path, "add", "-A")
        _git(path, "commit", "-q", "-m", "work")
        return _git(path, "rev-parse", "HEAD")

    def commit(self, msg: str) -> str:
        _git(self.root, "add", "-A", "--", ".", ":!private")
        for sub, path in self.subs.items():
            head = _git(path, "rev-parse", "HEAD")
            _git(self.root, "update-index", "--add", "--cacheinfo", "160000,%s,%s" % (head, sub))
        _git(self.root, "commit", "-q", "--allow-empty", "-m", msg)
        return _git(self.root, "rev-parse", "HEAD")

    def tree(self, rev: str = "HEAD") -> str:
        return _git(self.root, "rev-parse", "%s^{tree}" % rev)


def _record(
    world: World, legs: Sequence[str] = bct.REQUIRED_LEGS, onprem: bool = True
) -> pathlib.Path:
    return bct.record(
        world.root,
        status=bct.VERIFIED,
        legs=legs,
        onprem=onprem,
        run_id="t-run",
        started_at="2026-01-01T00:00:00Z",
        finished_at="2026-01-01T00:05:00Z",
    )


def _admit(world: World, rev: str = "HEAD") -> bct.Verdict:
    tree = world.tree(rev)
    return bct.admit(
        world.root,
        tree,
        bct.inputs_of_tree(world.root, tree),
        bct.pointers_of_tree(world.root, tree),
    )


# --------------------------------------------------------------------------- the path tables


@pytest.mark.parametrize(
    ("hit", "path", "want"),
    [
        (bct.console_hit, "packages/cli/src/commands/backup-ops.ts", True),
        (bct.console_hit, "packages/cli/src/commands/backup.ts", True),
        (bct.console_hit, "packages/cli/src/commands/repo-backup-list.ts", True),
        (bct.console_hit, "packages/cli/src/services/backup/dr-nudge.ts", True),
        (bct.console_hit, ".ci/rediacc_ci/drills/backup.py", True),
        (bct.console_hit, ".ci/rediacc_ci/drills/backup_renet.py", True),
        (bct.console_hit, ".ci/rediacc_ci/drills/backup_roundtrip.py", True),
        (bct.console_hit, ".ci/rediacc_ci/drills/backup_onprem.py", True),
        (bct.console_hit, "packages/cli/src/commands/__tests__/backup-storage.test.ts", False),
        (bct.console_hit, "packages/cli/src/commands/repo-create-delete.ts", False),
        (bct.console_hit, ".ci/rediacc_ci/drills/backup_check_trigger.py", False),
        (bct.renet_hit, "cmd/renet/backup_push.go", True),
        (bct.renet_hit, "cmd/renet/backup.go", True),
        (bct.renet_hit, "cmd/renet/datastore_init.go", True),
        (bct.renet_hit, "pkg/chunkstore/toccrypt/toc.go", True),
        (bct.renet_hit, "go.mod", True),
        (bct.renet_hit, "pkg/snapshot/snap.go", True),
        (bct.renet_hit, "pkg/restorepath/walk.go", True),
        (bct.renet_hit, "pkg/snapshot/snap_test.go", False),
        (bct.renet_hit, "pkg/chunkstore/store_test.go", False),
        (bct.renet_hit, "pkg/license/x.go", False),
        (bct.renet_hit, "cmd/renet/sandbox_exec.go", False),
        (bct.account_hit, "src/services/backup-gc.service.ts", True),
        (bct.account_hit, "src/entry/on-premise.ts", True),
        (bct.account_hit, "src/routes/test.ts", True),
        (bct.account_hit, "src/routes/backup-stores.ts", True),
        (bct.account_hit, "src/dto/backup-replication.dto.ts", True),
        (bct.account_hit, "src/entry/on-premise-env.ts", True),
        (bct.account_hit, "src/routes/on-premise-index.ts", True),
        (bct.account_hit, "src/entry/dev-gateway.ts", True),
        (bct.account_hit, "tests/integration/sales-digest.test.ts", False),
        (bct.account_hit, "web/src/build/__tests__/asset-guard.test.ts", False),
        (bct.account_hit, "drizzle/0049_backup_storage.sql", True),
        (bct.account_hit, "src/routes/licenses.ts", False),
        (bct.account_hit, "tests/integration/backup-lifecycle.test.ts", False),
    ],
)
def test_path_tables_select_backup_code_and_nothing_else(hit, path, want):
    assert hit(path) is want


def _tracked(cwd: pathlib.Path) -> list[str] | None:
    proc = subprocess.run(
        ["git", "-C", str(cwd), "ls-files"], capture_output=True, text=True, check=False
    )
    return proc.stdout.splitlines() if proc.returncode == 0 and proc.stdout else None


def _matches(pattern: str, files: list[str]) -> bool:
    if pattern.endswith("/"):
        return any(f.startswith(pattern) for f in files)
    return any(fnmatch.fnmatchcase(f, pattern) for f in files)


def test_every_console_entry_matches_a_tracked_file():
    """An entry matching no tracked file is a trigger that can never fire, the `scripts/**/*.js` shape."""
    files = _tracked(REPO)
    assert files, "git ls-files returned nothing for the console checkout"
    dead = [p for p in bct.CONSOLE_PATHS if not _matches(p, files)]
    assert not dead, "CONSOLE_PATHS entries matching no tracked file: %s" % dead


@pytest.mark.parametrize(
    ("sub", "table"),
    [
        (bct.RENET_SUBMODULE, bct.RENET_PATHS),
        (bct.ACCOUNT_SUBMODULE, bct.ACCOUNT_PATHS),
    ],
)
def test_every_submodule_entry_matches_a_tracked_file(sub, table):
    files = _tracked(REPO / sub) if (REPO / sub / ".git").exists() else None
    if files is None:
        pytest.skip("%s is not checked out here; its table is judged where it is" % sub)
        return
    dead = [p for p in table if not _matches(p, files)]
    assert not dead, "%s entries matching no tracked file: %s" % (sub, dead)


# --------------------------------------------------------------------------- the range


def test_changed_paths_reads_console_and_submodule_hits(tmp_path):
    w = World(tmp_path / "c")
    _write(w.root, CONSOLE_FILE, "export const a = 2;\n")
    w.sub_commit(bct.RENET_SUBMODULE, {RENET_FILE: "package chunkstore\n", "pkg/x/y.go": "x\n"})
    tip = w.commit("work")
    changed = bct.changed_paths(w.root, w.seed, "push", tip)
    assert changed.hits == (CONSOLE_FILE, "private/renet/%s" % RENET_FILE)
    assert changed.touched


def test_changed_paths_ignores_tests_and_unrelated_files(tmp_path):
    w = World(tmp_path / "c")
    w.sub_commit(bct.RENET_SUBMODULE, {"pkg/chunkstore/store_test.go": "x\n"})
    _write(w.root, "docs/x.md", "x\n")
    tip = w.commit("work")
    assert not bct.changed_paths(w.root, w.seed, "push", tip).touched


def test_changed_paths_names_an_uncomputable_range(tmp_path):
    w = World(tmp_path / "c")
    fake = "0123456789abcdef0123456789abcdef01234567"
    _git(w.root, "update-index", "--cacheinfo", "160000,%s,%s" % (fake, bct.RENET_SUBMODULE))
    _git(w.root, "commit", "-q", "-m", "fake old")
    old = _git(w.root, "rev-parse", "HEAD")
    tip = w.commit("real again")
    changed = bct.changed_paths(w.root, old, "push", tip)
    assert changed.touched
    assert changed.unknown
    assert changed.unknown[0].startswith("private/renet %s" % fake)


# --------------------------------------------------------------------------- the receipt


def test_record_writes_a_verified_receipt_that_admits_its_tree(tmp_path):
    w = World(tmp_path / "c")
    path = _record(w)
    assert path == w.root / bct.CACHE_DIR / bct.LATEST
    assert (w.root / bct.CACHE_DIR / ("%s.json" % w.tree())).is_file()
    verdict = _admit(w)
    assert (verdict.ok, verdict.code) == (True, "ok")


def test_record_downgrades_a_partial_run_to_not_verified(tmp_path):
    w = World(tmp_path / "c")
    _record(w, legs=[leg for leg in bct.REQUIRED_LEGS if leg != "l"])
    latest = bct.read_latest(w.root)
    assert latest is not None
    assert latest["status"] == bct.NOT_VERIFIED
    assert latest["reason"]["class"] == "legs-partial"
    assert "l" in latest["reason"]["detail"]
    assert _admit(w).code == "not-verified"


def test_record_refuses_to_vouch_for_head_after_uncommitted_trigger_edits(tmp_path):
    w = World(tmp_path / "c")
    _write(w.root, CONSOLE_FILE, "an uncommitted change the drill ran\n")
    _record(w)
    latest = bct.read_latest(w.root)
    assert latest is not None
    assert latest["status"] == bct.NOT_VERIFIED
    assert latest["reason"]["class"] == "dirty-inputs"
    assert _admit(w).code == "not-verified"


def test_record_without_the_onprem_variant_is_not_verified(tmp_path):
    w = World(tmp_path / "c")
    _record(w, onprem=False)
    assert _admit(w).code == "not-verified"


def test_validate_refuses_a_verified_receipt_short_of_a_leg(tmp_path):
    w = World(tmp_path / "c")
    _record(w)
    latest = bct.read_latest(w.root)
    assert latest is not None
    latest["legs"] = ["a"]
    assert any("required leg" in e for e in bct.validate(latest))
    with pytest.raises(ValueError, match="required leg"):
        bct.write(w.root, latest)


def test_no_receipt(tmp_path):
    assert _admit(World(tmp_path / "c")).code == "no-receipt"


def test_a_docs_commit_after_the_run_keeps_the_key(tmp_path):
    w = World(tmp_path / "c")
    _record(w)
    _write(w.root, "docs/later.md", "x\n")
    w.commit("docs")
    assert _admit(w).ok


def test_a_console_trigger_edit_after_the_run_is_other_inputs(tmp_path):
    w = World(tmp_path / "c")
    _record(w)
    _write(w.root, CONSOLE_FILE, "export const a = 3;\n")
    w.commit("edit")
    assert _admit(w).code == "other-inputs"


def test_a_renet_backup_change_after_the_run_is_a_stale_gitlink(tmp_path):
    w = World(tmp_path / "c")
    _record(w)
    w.sub_commit(bct.RENET_SUBMODULE, {RENET_FILE: "package chunkstore // changed\n"})
    w.commit("pointer")
    verdict = _admit(w)
    assert verdict.code == "stale-gitlink"
    assert "private/renet" in verdict.message
    assert "backup paths differ" in verdict.message


def test_a_renet_change_in_the_vm_backup_area_alone_is_a_stale_gitlink(tmp_path):
    """`pkg/snapshot/` is in the proof-tiers `backup` area and in no `RENET_PATHS` entry: vm:check reads this receipt for it, so the key must cover it."""
    assert not bct.watched("pkg/snapshot/snap.go", bct.RENET_PATHS)
    w = World(tmp_path / "c")
    _record(w)
    w.sub_commit(bct.RENET_SUBMODULE, {"pkg/snapshot/snap.go": "package snapshot\n"})
    w.commit("pointer")
    assert _admit(w).code == "stale-gitlink"


def test_an_unrelated_renet_move_after_the_run_keeps_the_key(tmp_path):
    w = World(tmp_path / "c")
    _record(w)
    w.sub_commit(
        bct.RENET_SUBMODULE,
        {"README.md": "unrelated\n", "pkg/chunkstore/store_test.go": "package chunkstore\n"},
    )
    w.commit("pointer")
    verdict = _admit(w)
    assert (verdict.ok, verdict.code) == (True, "ok")


def test_an_account_backup_route_change_after_the_run_is_a_stale_gitlink(tmp_path):
    w = World(tmp_path / "c")
    _record(w)
    w.sub_commit(bct.ACCOUNT_SUBMODULE, {"src/routes/backups.ts": "export const r = 2;\n"})
    w.commit("pointer")
    verdict = _admit(w)
    assert verdict.code == "stale-gitlink"
    assert "private/account" in verdict.message


# The two files of account e86c4f2d, the commit whose gitlink voided a VERIFIED receipt under the old exact-gitlink key (worklist #ed0350bf).
ACCOUNT_TEST_ONLY = {
    "tests/integration/sales-digest.test.ts": "it('pins a date', () => {});\n",
    "web/src/build/__tests__/asset-guard.test.ts": "it('guards', () => {});\n",
}


def test_a_test_only_account_change_after_the_run_keeps_the_key(tmp_path):
    w = World(tmp_path / "c")
    _record(w)
    w.sub_commit(bct.ACCOUNT_SUBMODULE, ACCOUNT_TEST_ONLY)
    w.sub_commit(bct.ACCOUNT_SUBMODULE, {"src/routes/licenses.ts": "export const l = 1;\n"})
    w.commit("pointer")
    verdict = _admit(w)
    assert (verdict.ok, verdict.code) == (True, "ok")


def test_the_submodule_key_reads_the_trigger_table(tmp_path, monkeypatch):
    """The control on the control: with a table that watches every account file, the same test-only move must void the receipt, so the green above comes from the table and not from a digest that ignores the submodule."""
    w = World(tmp_path / "c")
    _record(w)
    w.sub_commit(bct.ACCOUNT_SUBMODULE, ACCOUNT_TEST_ONLY)
    w.commit("pointer")
    monkeypatch.setitem(bct._SUBMODULE_HIT, bct.ACCOUNT_SUBMODULE, lambda _p: True)
    assert _admit(w).code == "stale-gitlink"


def test_a_receipt_gitlink_missing_from_the_submodule_is_unchecked(tmp_path):
    w = World(tmp_path / "c")
    _record(w)
    latest = bct.read_latest(w.root)
    assert latest is not None
    latest["renet"]["pointer"] = latest["renet"]["checkout"] = (
        "0123456789abcdef0123456789abcdef01234567"
    )
    latest["tree"] = "f" * 40
    bct.write(w.root, latest)
    (w.root / bct.CACHE_DIR / ("%s.json" % w.tree())).unlink()
    verdict = _admit(w)
    assert verdict.code == "stale-gitlink"
    assert "UNCHECKED" in verdict.message


def test_a_none_receipt_gitlink_renders_as_none_in_the_unchecked_message(tmp_path, monkeypatch):
    """Review 5f99e9e8.1: an absent receipt gitlink reads 'none', not 'None'."""
    monkeypatch.setattr(bct, "submodule_inputs", lambda *_a: None)
    why = bct._stale_pointer(tmp_path, "private/renet", None, "abcdef0123456789")
    assert "at none, abcdef012345" in why
    assert "None" not in why


def test_a_checkout_off_the_pointer_is_refused(tmp_path):
    w = World(tmp_path / "c")
    w.sub_commit(bct.RENET_SUBMODULE, {"README.md": "ahead\n"})
    # The console still points at the seed renet while the drill ran the newer checkout.
    _record(w)
    assert _admit(w).code == "checkout-mismatch"


def test_a_modified_checkout_is_refused(tmp_path):
    w = World(tmp_path / "c")
    _write(w.subs[bct.RENET_SUBMODULE], RENET_FILE, "package chunkstore // dirty\n")
    _record(w)
    assert _admit(w).code == "modified-checkout"


def test_an_unrelated_dirty_file_in_a_submodule_is_not_modified(tmp_path):
    w = World(tmp_path / "c")
    _write(w.subs[bct.RENET_SUBMODULE], "docs/notes.md", "dirty\n")
    _record(w)
    assert _admit(w).ok


# --------------------------------------------------------------------------- the git-level check


def _cli(world: World, tip: str, base: str = "") -> subprocess.CompletedProcess[str]:
    argv = [
        sys.executable,
        "-m",
        "rediacc_ci.drills.backup_check_trigger",
        "check",
        "--root",
        str(world.root),
        "--tip",
        tip,
    ]
    if base:
        argv += ["--base", base]
    return subprocess.run(
        argv,
        capture_output=True,
        text=True,
        check=False,
        env={**ENV, "PYTHONPATH": str(REPO / ".ci")},
    )


def test_check_command_untouched_admitted_and_refused(tmp_path):
    w = World(tmp_path / "c")
    _write(w.root, "docs/x.md", "x\n")
    docs = w.commit("docs")
    quiet = _cli(w, docs)
    assert (quiet.returncode, "touches no backup path" in quiet.stdout) == (0, True)

    _write(w.root, CONSOLE_FILE, "export const a = 2;\n")
    tip = w.commit("work")
    refused = _cli(w, tip)
    assert refused.returncode == 1
    assert "[no-receipt]" in refused.stderr
    assert CONSOLE_FILE in refused.stderr

    _record(w)
    admitted = _cli(w, tip)
    assert admitted.returncode == 0, admitted.stderr
    assert "VERIFIED receipt t-run" in admitted.stdout


def test_check_command_with_no_base_is_unjudged(tmp_path):
    w = World(tmp_path / "c")
    _git(w.root, "update-ref", "-d", "refs/remotes/origin/main")
    done = _cli(w, "HEAD")
    assert done.returncode == 2
    assert "cannot be judged" in done.stderr


# --------------------------------------------------------------------------- the drill runners' call


def _drill(world: World, *, count: int = 30, failures: int = 0, selftest: bool = False):
    """The four `lib.Drill` facts `record_drill` reads, over the fixture world."""
    return types.SimpleNamespace(
        root=world.root,
        name="backup",
        selftest=selftest,
        count=count,
        failures=failures,
        started_at=1767225600,
    )


def _latest(world: World) -> dict:
    latest = bct.read_latest(world.root)
    assert latest is not None
    return latest


def test_a_passing_legs_run_and_a_passing_onprem_run_write_one_verified_receipt(tmp_path):
    w = World(tmp_path / "c")
    path = bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    assert path == w.root / bct.CACHE_DIR / bct.LATEST
    half = _latest(w)
    assert (half["status"], half["reason"]["class"], half["onprem"]) == (
        bct.NOT_VERIFIED,
        "legs-partial",
        False,
    )
    assert _admit(w).code == "not-verified"

    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    whole = _latest(w)
    assert (whole["status"], whole["onprem"], whole["legs"]) == (
        bct.VERIFIED,
        True,
        sorted(bct.REQUIRED_LEGS),
    )
    assert whole["tree"] == w.tree()
    assert _admit(w).ok


def test_the_first_half_says_the_receipt_waits_for_the_other(tmp_path, capsys):
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    err = capsys.readouterr().err
    assert "NOT_VERIFIED until `./run.sh drill backup-onprem` runs for this tree" in err
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    assert "NOT_VERIFIED until" not in capsys.readouterr().err


def test_the_onprem_half_first_names_the_legs_drill_as_the_wait(tmp_path, capsys):
    """Finding 2514d37e.1: a legs-partial receipt missing a required leg points at `drill backup`, and only at it."""
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    err = capsys.readouterr().err
    assert "NOT_VERIFIED until `./run.sh drill backup` runs for this tree" in err
    assert "drill backup-onprem" not in err


def test_the_halves_combine_in_either_order(tmp_path):
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    assert _latest(w)["reason"]["class"] == "legs-partial"
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    assert _admit(w).ok


def test_a_legs_subset_never_completes_the_receipt(tmp_path):
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, ["a", "g"])
    latest = _latest(w)
    assert latest["status"] == bct.NOT_VERIFIED
    assert "l" in latest["reason"]["detail"]
    assert _admit(w).code == "not-verified"


def test_a_failed_rerun_withdraws_its_half_and_keeps_the_other(tmp_path):
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    assert _admit(w).ok

    bct.record_drill(_drill(w, failures=2), bct.ONPREM_HALF, 1)
    failed = _latest(w)
    assert (failed["status"], failed["reason"]["class"], failed["onprem"]) == (
        bct.FAILED,
        "assertions-failed",
        False,
    )
    assert failed["legs"] == sorted(bct.REQUIRED_LEGS)
    assert _admit(w).code == "failed"

    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    assert _admit(w).ok


def test_a_half_from_another_tree_is_never_carried(tmp_path):
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    _write(w.root, CONSOLE_FILE, "export const a = 4;\n")
    w.commit("edit after the legs run")
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    latest = _latest(w)
    assert (latest["status"], latest["legs"]) == (bct.NOT_VERIFIED, [])
    assert _admit(w).code == "not-verified"


def test_a_half_from_another_renet_checkout_is_never_carried(tmp_path):
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    # The same console tree, but renet moved under it between the two runs.
    w.sub_commit(bct.RENET_SUBMODULE, {RENET_FILE: "package chunkstore\n"})
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    assert _latest(w)["legs"] == []


def test_legs_run_over_uncommitted_edits_are_never_carried(tmp_path):
    w = World(tmp_path / "c")
    _write(w.root, CONSOLE_FILE, "an uncommitted change the legs ran\n")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    dirty = _latest(w)
    assert dirty["legs"] == sorted(bct.REQUIRED_LEGS)
    assert dirty["inputs"] != bct.inputs_of_tree(w.root, w.tree())
    # The edit is reverted, so the tree is clean again, but those legs ran other code.
    _write(w.root, CONSOLE_FILE, "export const a = 1;\n")
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    assert _latest(w)["legs"] == []
    assert _admit(w).code == "not-verified"


def test_a_stale_verified_receipt_refuses_the_next_backup_change(tmp_path):
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    assert _admit(w).ok
    _write(w.root, CONSOLE_FILE, "export const a = 5;\n")
    w.commit("a backup change after the drills")
    assert _admit(w).code == "other-inputs"
    w.sub_commit(bct.RENET_SUBMODULE, {RENET_FILE: "package chunkstore\n"})
    w.commit("and a renet move")
    assert _admit(w).code == "stale-gitlink"


@pytest.mark.parametrize(
    ("rc", "count", "failures", "status", "klass"),
    [
        (0, 30, 0, bct.VERIFIED, None),
        (1, 30, 2, bct.FAILED, "assertions-failed"),
        (0, 0, 0, bct.NOT_VERIFIED, "skipped"),
        (1, 0, 0, bct.NOT_VERIFIED, "drill-unavailable"),
    ],
)
def test_drill_outcome_maps_every_exit(rc, count, failures, status, klass):
    got, reason = bct.drill_outcome(rc=rc, count=count, failures=failures)
    assert got == status
    assert (reason or {}).get("class") == klass


def test_a_selftest_run_records_nothing(tmp_path):
    w = World(tmp_path / "c")
    assert bct.record_drill(_drill(w, selftest=True), bct.LEGS_HALF, 1, bct.REQUIRED_LEGS) is None
    assert bct.read_latest(w.root) is None


def test_record_half_refuses_an_unknown_half(tmp_path):
    w = World(tmp_path / "c")
    with pytest.raises(ValueError, match="half"):
        bct.record_half(
            w.root, half="both", status=bct.VERIFIED, run_id="r", started_at="", finished_at=""
        )


def _passing_run_all(self) -> int:
    self.d.assert_equal("1", "1", "a fixture assertion")
    return self.d.summary()


def test_the_backup_runner_records_the_legs_half_it_ran(monkeypatch):
    calls = []
    monkeypatch.setattr(backup.Backup, "run_all", _passing_run_all)
    monkeypatch.setattr(backup.Backup, "teardown_hook", lambda _self: None)
    monkeypatch.setattr(
        bct, "record_drill", lambda _drill, half, rc, legs=(): calls.append((half, rc, list(legs)))
    )
    assert backup.main(["--legs", "a,g"]) == 0
    assert calls == [(bct.LEGS_HALF, 0, ["a", "g"])]


def test_the_onprem_runner_records_the_onprem_half(monkeypatch):
    calls = []
    monkeypatch.setattr(
        backup_onprem.OnPrem, "__init__", lambda self, drill: setattr(self, "d", drill)
    )
    monkeypatch.setattr(backup_onprem.OnPrem, "run_all", _passing_run_all)
    monkeypatch.setattr(
        bct, "record_drill", lambda _drill, half, rc, legs=(): calls.append((half, rc, list(legs)))
    )
    assert backup_onprem.main([]) == 0
    assert calls == [(bct.ONPREM_HALF, 0, [])]


# --------------------------------------------------------------------------- a refused or partial run (#dd677829)


def test_a_partial_passing_run_leaves_a_verified_receipt_alone(tmp_path):
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    before = (w.root / bct.CACHE_DIR / bct.LATEST).read_text()
    assert _admit(w).ok

    assert (
        bct.record_drill(_drill(w), bct.LEGS_HALF, 0, ["a", "b", "t", "u", "v", "w", "x"]) is None
    )
    assert (w.root / bct.CACHE_DIR / bct.LATEST).read_text() == before
    assert _admit(w).ok


def test_a_partial_run_that_stopped_early_leaves_a_verified_receipt_alone(tmp_path):
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    assert bct.record_drill(_drill(w, count=0), bct.LEGS_HALF, 1, ["t", "u"]) is None
    assert _admit(w).ok


def _verified(w):
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    assert _admit(w).ok
    return (w.root / bct.CACHE_DIR / bct.LATEST).read_text()


def test_a_partial_run_over_uncommitted_edits_keeps_the_trees_verified_receipt(tmp_path):
    """#815e6225: the partial run's digest differs from the full run's, yet the tree's verdict stays."""
    w = World(tmp_path / "c")
    before = _verified(w)
    _write(w.root, CONSOLE_FILE, "an uncommitted edit under the partial run\n")
    assert bct.record_drill(_drill(w), bct.LEGS_HALF, 0, ["a", "n"]) is None
    assert (w.root / bct.CACHE_DIR / bct.LATEST).read_text() == before
    assert _latest(w)["status"] == bct.VERIFIED
    assert (w.root / bct.CACHE_DIR / ("%s.json" % w.tree())).read_text() == before


def test_a_partial_run_over_a_moved_renet_checkout_keeps_the_trees_verified_receipt(tmp_path):
    w = World(tmp_path / "c")
    before = _verified(w)
    sub = w.root / bct.RENET_SUBMODULE
    _write(sub, RENET_FILE, "package chunkstore // edited under the partial run\n")
    assert bct.record_drill(_drill(w), bct.LEGS_HALF, 0, ["a", "s"]) is None
    assert (w.root / bct.CACHE_DIR / bct.LATEST).read_text() == before


def test_a_full_run_that_fails_replaces_the_verified_receipt(tmp_path):
    """CONTROL: a full selection is never protected."""
    w = World(tmp_path / "c")
    _verified(w)
    path = bct.record_drill(_drill(w, count=0), bct.LEGS_HALF, 1, bct.REQUIRED_LEGS)
    assert path is not None
    assert _latest(w)["status"] == bct.NOT_VERIFIED
    assert _admit(w).code == "not-verified"


def test_a_partial_run_that_failed_is_still_recorded(tmp_path):
    """CONTROL: the rule above hides nothing, a leg that really failed replaces the VERIFIED verdict."""
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    path = bct.record_drill(_drill(w, failures=2), bct.LEGS_HALF, 1, ["a", "u"])
    assert path is not None
    assert _latest(w)["status"] == bct.FAILED
    assert _admit(w).code == "failed"


def test_a_partial_run_with_no_verified_receipt_on_file_is_still_recorded(tmp_path):
    """CONTROL: with nothing VERIFIED to protect, the partial run writes its NOT_VERIFIED receipt as before."""
    w = World(tmp_path / "c")
    assert bct.record_drill(_drill(w), bct.LEGS_HALF, 0, ["a", "g"]) is not None
    assert _latest(w)["status"] == bct.NOT_VERIFIED


def test_a_partial_run_does_not_protect_a_receipt_of_another_tree(tmp_path):
    """CONTROL: only a VERIFIED receipt for this exact checkout is protected."""
    w = World(tmp_path / "c")
    bct.record_drill(_drill(w), bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    bct.record_drill(_drill(w), bct.ONPREM_HALF, 0)
    _write(w.root, CONSOLE_FILE, "export const a = 2;\n")
    w.commit("a second tree")
    assert bct.record_drill(_drill(w), bct.LEGS_HALF, 0, ["a", "g"]) is not None
    assert _latest(w)["tree"] == w.tree()
    assert _latest(w)["status"] == bct.NOT_VERIFIED


@pytest.mark.parametrize(
    "legs", [["t", "u", "v", "w", "x"], ["a", "t"], ["a", "w"], ["u"], ["x"], ["v"]]
)
def test_a_refused_leg_selection_writes_no_receipt(monkeypatch, legs):
    calls = []
    monkeypatch.setattr(backup.Backup, "teardown_hook", lambda _self: None)
    monkeypatch.setattr(bct, "record_drill", lambda *args, **_kwargs: calls.append(args))
    assert backup.main(["--legs", ",".join(legs)]) == 1
    assert calls == []


def test_the_refusal_names_the_legs_that_were_selected(monkeypatch, capsys):
    monkeypatch.setattr(backup.Backup, "teardown_hook", lambda _self: None)
    monkeypatch.setattr(bct, "record_drill", lambda *_args, **_kwargs: None)
    assert backup.main(["--legs", "a,t,u,v,w,x"]) == 1
    captured = capsys.readouterr()
    text = captured.out + captured.err
    assert "Legs t to x need --renet" in text
    assert "b to o" not in text
    assert "b-f" not in text


def test_a_leg_selection_that_runs_still_records(monkeypatch):
    """CONTROL: the refusal flag is what suppresses the record, not the runner."""
    calls = []
    monkeypatch.setattr(backup.Backup, "run_all", _passing_run_all)
    monkeypatch.setattr(backup.Backup, "teardown_hook", lambda _self: None)
    monkeypatch.setattr(bct, "record_drill", lambda *args, **_kwargs: calls.append(args))
    assert backup.main(["--legs", "a,g"]) == 0
    assert len(calls) == 1


# --------------------------------------------------------------------------- a pinned drill (D1.4)


def _pinned_clone(world: World, tmp_path: pathlib.Path, rev: str) -> pathlib.Path:
    """A clone of the world's console repo at `rev`, with its own submodule checkouts at that tree's pointers."""
    clone = tmp_path / "clone"
    _git(tmp_path, "clone", "-q", str(world.root), str(clone))
    _git(clone, "checkout", "-q", "--detach", rev)
    pointers = bct.pointers_of_tree(world.root, world.tree(rev))
    for sub in bct.SUBMODULES:
        path = clone / sub
        path.mkdir(parents=True, exist_ok=True)
        _git(path, "clone", "-q", str(world.subs[sub]), ".")
        _git(path, "checkout", "-q", "--detach", pointers[sub])
    return clone


def test_a_receipt_from_a_clone_at_an_ancestor_names_that_tree_and_pointers(tmp_path):
    w = World(tmp_path / "world")
    pinned = w.commit("pinned")
    pointers = bct.pointers_of_tree(w.root, w.tree(pinned))
    w.sub_commit(bct.RENET_SUBMODULE, {"cmd/renet/other.go": "moved\n"})
    later = w.commit("later")
    assert w.tree(later) != w.tree(pinned)
    clone = _pinned_clone(w, tmp_path, pinned)
    drill = types.SimpleNamespace(
        root=clone,
        name="backup",
        selftest=False,
        count=30,
        failures=0,
        started_at=1767225600,
        commit=pinned,
    )
    assert bct.record_drill(drill, bct.LEGS_HALF, 0, bct.REQUIRED_LEGS) is not None
    assert bct.record_drill(drill, bct.ONPREM_HALF, 0) is not None
    receipt = bct.read_latest(clone) or {}
    assert receipt["status"] == bct.VERIFIED
    assert receipt["tree"] == w.tree(pinned)
    assert receipt["head"] == pinned
    assert receipt["renet"]["pointer"] == pointers[bct.RENET_SUBMODULE]
    assert receipt["account"]["pointer"] == pointers[bct.ACCOUNT_SUBMODULE]
    assert bct.read_archive(clone, w.tree(pinned)) == receipt


def test_a_pin_taken_in_the_main_checkout_records_the_pinned_tree_not_head(tmp_path):
    w = World(tmp_path / "world")
    pinned = w.commit("pinned")
    _write(w.root, "docs/note.md", "later\n")
    w.commit("later")
    path = bct.record(
        w.root,
        status=bct.VERIFIED,
        legs=bct.REQUIRED_LEGS,
        onprem=True,
        run_id="t",
        started_at="2026-01-01T00:00:00Z",
        finished_at="2026-01-01T00:05:00Z",
        commit=pinned,
    )
    receipt = bct.read_archive(w.root, w.tree(pinned)) or {}
    assert path.name == bct.LATEST
    assert receipt["tree"] == w.tree(pinned) != w.tree("HEAD")
    assert receipt["head"] == pinned


def test_a_pin_that_names_no_commit_is_refused_and_records_nothing(tmp_path, capsys):
    w = World(tmp_path / "c")
    drill = _drill(w)
    drill.commit = "0" * 40
    assert bct.record_drill(drill, bct.LEGS_HALF, 0, bct.REQUIRED_LEGS) is None
    assert "NOT written" in capsys.readouterr().err
    assert bct.read_latest(w.root) is None


def test_an_empty_pin_is_refused_rather_than_recorded_as_head(tmp_path, capsys):
    """`--commit ""`, or `--commit` as the last argument, parses to "": refused, never HEAD."""
    w = World(tmp_path / "c")
    drill = _drill(w)
    drill.commit = ""
    assert bct.record_drill(drill, bct.LEGS_HALF, 0, bct.REQUIRED_LEGS) is None
    assert "NOT written" in capsys.readouterr().err
    assert bct.read_latest(w.root) is None


def test_a_call_with_no_pin_records_head_as_before(tmp_path):
    w = World(tmp_path / "c")
    drill = _drill(w)
    bct.record_drill(drill, bct.LEGS_HALF, 0, bct.REQUIRED_LEGS)
    bct.record_drill(drill, bct.ONPREM_HALF, 0)
    assert _latest(w)["tree"] == w.tree("HEAD")
    assert _latest(w)["status"] == bct.VERIFIED


def test_the_runners_take_a_commit_flag(monkeypatch):
    seen = []
    monkeypatch.setattr(backup.Backup, "run_all", _passing_run_all)
    monkeypatch.setattr(backup.Backup, "teardown_hook", lambda _self: None)
    monkeypatch.setattr(bct, "record_drill", lambda *args: seen.append(args[0].commit))
    # The checkout sits at the commit, so both run in place.
    monkeypatch.setattr(bct, "pinned_run", lambda *_args: None)
    assert backup.main(["--legs", "a", "--commit", "abc123"]) == 0
    monkeypatch.setattr(
        backup_onprem.OnPrem, "__init__", lambda self, drill: setattr(self, "d", drill)
    )
    monkeypatch.setattr(backup_onprem.OnPrem, "run_all", _passing_run_all)
    assert backup_onprem.main(["--commit", "def456"]) == 0
    assert seen == ["abc123", "def456"]


# --- `--commit` runs the drill at the commit it names (2026-12-23) --------------------------------------------------


def _pinned_world(tmp_path):
    """A live checkout one commit past `pin`, and the kept clone sitting at `pin`."""
    w = World(tmp_path / "live")
    pin = w.commit("tested")
    _write(w.root, CONSOLE_FILE, "export const a = 2;\n")
    w.commit("later")
    clone = tmp_path / "clone"
    _git(tmp_path, "clone", "-q", str(w.root), str(clone))
    _git(clone, "checkout", "-q", "--detach", pin)
    env = {**ENV, "CI_QUICK_CLONE_DIR": str(clone), "SEEN": str(w.root / "x")}
    return w, pin, clone, env


def _clone_drill(
    world, clone, tree, calls, *, rc=0, finished="2999-01-01T00:00:00Z", failed=False, build_rc=0
):
    """A stand-in for the clone's `run.sh drill`: it notes the call and leaves the receipt a run would leave, a real one but for its tree, time and status."""
    body = json.loads(_record(world).read_text(encoding="utf-8"))
    shutil.rmtree(bct.receipt_dir(world.root))
    body.update(tree=tree, finishedAt=finished)
    if failed:
        body.update(status=bct.FAILED, reason={"class": "assertions-failed", "detail": "1 of 2"})

    def run(argv, **kw):
        calls.append((argv, kw))
        if argv[0] == "npm":
            return types.SimpleNamespace(returncode=build_rc)
        out = bct.receipt_dir(clone)
        out.mkdir(parents=True, exist_ok=True)
        (out / bct.LATEST).write_text(json.dumps(body), encoding="utf-8")
        return types.SimpleNamespace(returncode=rc)

    return run


def test_a_pinned_drill_runs_in_the_clone_and_files_its_receipt_in_the_live_checkout(tmp_path):
    w, pin, clone, env = _pinned_world(tmp_path)
    _write(w.root, bct.PUBLIC_KEYS, "ACCOUNT_ED25519_PUBLIC_KEY=public\n")
    calls: list[Any] = []
    rc = bct.pinned_run(
        w.root,
        "backup",
        ["--legs", "a,p", "--commit", pin[:10], "--keep-work"],
        pin[:10],
        environ=env,
        run=_clone_drill(w, clone, w.tree(pin), calls),
    )
    assert rc == 0
    assert calls[0][0] == ["npm", "run", "-s", "build:packages"]
    assert calls[0][1]["cwd"] == str(clone)
    (argv, kw) = calls[1]
    assert argv == [str(clone / "run.sh"), "drill", "backup", "--legs", "a,p", "--keep-work"]
    assert kw["cwd"] == str(clone)
    assert (clone / bct.PUBLIC_KEYS).read_text(encoding="utf-8").endswith("=public\n")
    assert kw["env"]["SEEN"] == str(clone / "x"), "no variable may name the live checkout"
    filed = bct.read_latest(w.root)
    assert filed is not None
    assert filed["tree"] == w.tree(pin) != w.tree()
    assert filed["status"] == bct.VERIFIED
    assert (bct.receipt_dir(w.root) / f"{w.tree(pin)}.json").is_file()


def test_a_red_pinned_drill_keeps_its_exit_and_files_the_red_receipt(tmp_path):
    w, pin, clone, env = _pinned_world(tmp_path)
    run = _clone_drill(w, clone, w.tree(pin), [], rc=1, failed=True)
    assert bct.pinned_run(w.root, "backup", ["--commit", pin], pin, environ=env, run=run) == 1
    filed = bct.read_latest(w.root)
    assert filed is not None
    assert filed["status"] == bct.FAILED


@pytest.mark.parametrize("fault", ["another-tree", "older"])
def test_a_receipt_that_is_not_this_runs_is_never_filed(tmp_path, capsys, fault):
    w, pin, clone, env = _pinned_world(tmp_path)
    tree = w.tree() if fault == "another-tree" else w.tree(pin)
    finished = "2000-01-01T00:00:00Z" if fault == "older" else "2999-01-01T00:00:00Z"
    run = _clone_drill(w, clone, tree, [], finished=finished)
    assert bct.pinned_run(w.root, "backup", ["--commit", pin], pin, environ=env, run=run) == 1
    assert bct.read_latest(w.root) is None
    assert "no receipt was filed here" in capsys.readouterr().err


def test_a_clone_at_another_commit_is_refused_and_runs_nothing(tmp_path, capsys):
    w, pin, clone, env = _pinned_world(tmp_path)
    _git(clone, "checkout", "-q", "--detach", w.seed)
    calls: list[Any] = []
    run = _clone_drill(w, clone, w.tree(pin), calls)
    assert bct.pinned_run(w.root, "backup", ["--commit", pin], pin, environ=env, run=run) == 1
    assert calls == []
    assert "REFUSED" in capsys.readouterr().err


def test_packages_that_do_not_build_stop_the_run_before_the_drill(tmp_path, capsys):
    w, pin, clone, env = _pinned_world(tmp_path)
    calls: list[Any] = []
    run = _clone_drill(w, clone, w.tree(pin), calls, build_rc=2)
    assert bct.pinned_run(w.root, "backup", ["--commit", pin], pin, environ=env, run=run) == 1
    assert len(calls) == 1
    assert bct.read_latest(w.root) is None
    assert "build:packages exited 2" in capsys.readouterr().err


def test_a_checkout_at_the_commit_runs_in_place(tmp_path):
    w, _pin, clone, env = _pinned_world(tmp_path)
    head = _git(w.root, "rev-parse", "HEAD")
    calls: list[Any] = []
    run = _clone_drill(w, clone, w.tree(), calls)
    assert bct.pinned_run(w.root, "backup", ["--commit", head], head, environ=env, run=run) is None
    assert calls == []


@pytest.mark.parametrize(("module", "name"), [(backup, "backup"), (backup_onprem, "backup-onprem")])
def test_both_drills_hand_a_pinned_run_over(monkeypatch, module, name):
    seen = []

    def pinned(_root, drill, argv, commit):
        seen.append((drill, list(argv), commit))
        return 7

    monkeypatch.setattr(bct, "pinned_run", pinned)
    assert module.main(["--commit", "abc1234"]) == 7
    assert seen == [(name, ["--commit", "abc1234"], "abc1234")]
