"""Migration renumbering at landing (PLAN-landing-all D3, box MG1), in throwaway account-shaped repositories.

Nothing here touches a real checkout: every repository is built under a tmp directory, with git hooks off.
"""

from __future__ import annotations

import json
import re
import subprocess

import pytest

from rediacc_ci import paths as ci_paths
from rediacc_ci.dev import land_migrations as lm
from rediacc_ci.quality import prose_style

JOURNAL = "drizzle/meta/_journal.json"
BASE_TAGS = (
    "0187_config_modes",
    "0188_identity_session",
    "0190_identity_flows",
    "0191_owner_transfer",
)


def sh(cwd, *args):
    done = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


def journal_text(tags, start_when=1783800000000):
    entries = [
        {"idx": i, "version": "6", "when": start_when + i, "tag": tag, "breakpoints": True}
        for i, tag in enumerate(tags)
    ]
    return json.dumps({"version": "7", "dialect": "sqlite", "entries": entries}, indent=2) + "\n"


def read_journal(root):
    return json.loads((root / JOURNAL).read_text())


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "account"
    (root / "drizzle" / "meta").mkdir(parents=True)
    (root / "tests" / "integration").mkdir(parents=True)
    (root / "scripts").mkdir()
    hooks = tmp_path / "nohooks"
    hooks.mkdir()
    sh(root, "init", "-q", "-b", "live")
    sh(root, "config", "user.email", "t@example.invalid")
    sh(root, "config", "user.name", "t")
    sh(root, "config", "core.hooksPath", str(hooks))
    for tag in BASE_TAGS:
        (root / "drizzle" / ("%s.sql" % tag)).write_text("-- %s\n" % tag)
    (root / JOURNAL).write_text(journal_text(BASE_TAGS))
    (root / "scripts" / "keep.sh").write_text("echo keep\n")
    sh(root, "add", "--", ".")
    sh(root, "commit", "-q", "-m", "base")
    return root


def lease_commit(root, slug, number="0189", when=1783800000010, extra=None, message=None):
    """A lease commit adding `<number>_<slug>.sql` with its journal entry, a migration test and a script
    naming the tag, cut from live and left on a side branch; returns its sha. HEAD returns to live."""
    tag = "%s_%s" % (number, slug)
    branch = "lease-%s" % slug
    sh(root, "switch", "-q", "-c", branch, "live")
    (root / "drizzle" / ("%s.sql" % tag)).write_text("-- %s\n" % tag)
    journal = read_journal(root)
    journal["entries"].append(
        {
            "idx": len(journal["entries"]),
            "version": "6",
            "when": when,
            "tag": tag,
            "breakpoints": True,
        }
    )
    (root / JOURNAL).write_text(json.dumps(journal, indent=2) + "\n")
    (root / "tests" / "integration").mkdir(parents=True, exist_ok=True)
    test_name = "tests/integration/migration-%s-%s.test.ts" % (number, slug.replace("_", "-"))
    (root / test_name).write_text("const MIGRATION = '%s.sql';\n" % tag)
    script = "scripts/apply-%s.sh" % slug
    (root / script).write_text("wrangler d1 execute --file drizzle/%s.sql\n" % tag)
    paths = ["drizzle/%s.sql" % tag, JOURNAL, test_name, script]
    for name, text in (extra or {}).items():
        (root / name).write_text(text)
        paths.append(name)
    body = message or "feat(account): add %s\n\nPR-TASK: 79b7e92e\nPlan-Box: none -- fixture" % tag
    sh(root, "add", "--", *paths)
    sh(root, "commit", "-q", "-m", body, "--", *paths)
    sha = sh(root, "rev-parse", "HEAD")
    sh(root, "switch", "-q", "live")
    return sha


def sql_tags(root):
    return sorted(p.stem for p in (root / "drizzle").glob("*.sql"))


def assert_oracle(root):
    entries = read_journal(root)["entries"]
    assert [e["idx"] for e in entries] == list(range(len(entries)))
    assert len({e["when"] for e in entries}) == len(entries)
    assert sorted(e["tag"] for e in entries) == sql_tags(root)


def write_record(records, name, checkout):
    records.mkdir(exist_ok=True)
    body = {
        "submodules": {
            "private/account": {"pointer": checkout, "checkout": checkout, "modified": False}
        }
    }
    (records / name).write_text(json.dumps(body))


def test_two_leases_both_adding_0189_land_as_0189_and_the_next_free_number(repo, tmp_path):
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta", when=1783800000005)
    records = tmp_path / "records"
    records.mkdir()

    landed_first = lm.land_pick(repo, first, records_dir=records)
    assert landed_first.renames == []
    assert "0189_alpha" in sql_tags(repo)
    assert (repo / "tests/integration/migration-0189-alpha.test.ts").is_file()

    landed_second = lm.land_pick(repo, second, records_dir=records)
    assert landed_second.renames == [("0189_beta", "0192_beta")]
    assert sql_tags(repo) == sorted([*BASE_TAGS, "0189_alpha", "0192_beta"])
    assert not (repo / "drizzle/0189_beta.sql").exists()
    assert_oracle(repo)
    entries = read_journal(repo)["entries"]
    assert [e["tag"] for e in entries][-2:] == ["0191_owner_transfer", "0192_beta"]
    assert entries[-1]["when"] > entries[-2]["when"]

    renamed_test = repo / "tests/integration/migration-0192-beta.test.ts"
    assert renamed_test.is_file()
    assert not (repo / "tests/integration/migration-0189-beta.test.ts").exists()
    assert "0192_beta.sql" in renamed_test.read_text()
    assert "0189_beta" not in renamed_test.read_text()
    script = (repo / "scripts/apply-beta.sh").read_text()
    assert "drizzle/0192_beta.sql" in script
    assert "0189_beta" not in script

    assert sh(repo, "status", "--porcelain") == ""
    message = sh(repo, "log", "-1", "--format=%B")
    assert message.startswith("feat(account): add 0189_beta")
    assert "Migration-Renumbered: 0189_beta -> 0192_beta" in message
    assert message.rstrip().endswith("(cherry picked from commit %s)" % second)
    assert sh(repo, "rev-parse", "HEAD") == landed_second.sha


def test_a_free_number_is_untouched(repo, tmp_path):
    sha = lease_commit(repo, "alpha")
    landed = lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    assert landed.renames == []
    assert landed.bench_unapplied == []
    assert [e["tag"] for e in read_journal(repo)["entries"]] == sorted([*BASE_TAGS, "0189_alpha"])
    assert "Migration-Renumbered" not in sh(repo, "log", "-1", "--format=%B")
    assert_oracle(repo)


def test_control_without_renumbering_the_duplicate_number_stops(repo, tmp_path):
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta")
    lm.land_pick(repo, first, records_dir=tmp_path / "records")
    with pytest.raises(lm.MigrationStopError, match="0189"):
        lm.land_pick(repo, second, records_dir=tmp_path / "records", renumber=False)


def test_the_oracle_refuses_tags_not_matching_files_before_any_pick(repo, tmp_path):
    (repo / "drizzle/0191_owner_transfer.sql").unlink()
    sh(repo, "commit", "-q", "-m", "drop a file", "--", "drizzle/0191_owner_transfer.sql")
    sha = lease_commit(repo, "alpha")
    head = sh(repo, "rev-parse", "HEAD")
    with pytest.raises(lm.MigrationStopError, match="0191_owner_transfer"):
        lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    assert sh(repo, "rev-parse", "HEAD") == head
    assert sh(repo, "status", "--porcelain") == ""


def test_a_tag_in_a_bench_record_checkout_stops(repo, tmp_path):
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta")
    records = tmp_path / "records"
    lm.land_pick(repo, first, records_dir=records)
    write_record(records, "bench-eu.json", second)
    head = sh(repo, "rev-parse", "HEAD")
    with pytest.raises(lm.MigrationStopError, match=r"0189_beta.*bench-eu\.json"):
        lm.land_pick(repo, second, records_dir=records)
    assert sh(repo, "rev-parse", "HEAD") == head
    assert sh(repo, "status", "--porcelain") == ""


def test_a_bench_record_without_the_tag_lets_the_renumber_go_on(repo, tmp_path):
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta")
    records = tmp_path / "records"
    write_record(records, "bench-eu.json", sh(repo, "rev-parse", "live"))
    lm.land_pick(repo, first, records_dir=records)
    landed = lm.land_pick(repo, second, records_dir=records)
    assert landed.renames == [("0189_beta", "0192_beta")]


def test_a_missing_records_directory_stops_a_renumber_by_name(repo, tmp_path):
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta")
    lm.land_pick(repo, first, records_dir=tmp_path / "records")
    head = sh(repo, "rev-parse", "HEAD")
    with pytest.raises(lm.MigrationStopError, match=r"records directory .*does not exist"):
        lm.land_pick(repo, second, records_dir=tmp_path / "records")
    assert sh(repo, "rev-parse", "HEAD") == head


def test_control_a_missing_records_directory_does_not_stop_a_waived_renumber(repo, tmp_path):
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta")
    lm.land_pick(repo, first, records_dir=tmp_path / "records")
    landed = lm.land_pick(
        repo, second, records_dir=tmp_path / "records", bench_unapplied=["0189_beta"]
    )
    assert landed.renames == [("0189_beta", "0192_beta")]


def test_a_generator_of_remote_tags_is_checked_against_every_pending_tag(repo, tmp_path):
    records = tmp_path / "records"
    records.mkdir()
    renames = [("0189_alpha", "0192_alpha"), ("0189_beta", "0193_beta")]
    with pytest.raises(lm.MigrationStopError, match="0189_beta is applied on bench"):
        lm._bench_check(repo, renames, records, [], (t for t in ["0189_beta"]))


def test_control_remote_tags_naming_no_pending_tag_let_the_renumber_go_on(repo, tmp_path):
    records = tmp_path / "records"
    records.mkdir()
    renames = [("0189_alpha", "0192_alpha"), ("0189_beta", "0193_beta")]
    assert lm._bench_check(repo, renames, records, [], (t for t in ["0150_other"])) == []


@pytest.mark.parametrize(
    "body",
    [
        "{not json",
        json.dumps({"submodules": {}}),
        json.dumps({"submodules": {"private/account": {"checkout": "f" * 40}}}),
    ],
    ids=["unparsable", "no-account-checkout", "unknown-commit"],
)
def test_an_unreadable_record_stops(repo, tmp_path, body):
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta")
    records = tmp_path / "records"
    lm.land_pick(repo, first, records_dir=records)
    records.mkdir(exist_ok=True)
    (records / "bench-us.json").write_text(body)
    with pytest.raises(lm.MigrationStopError, match=re.escape("bench-us.json")):
        lm.land_pick(repo, second, records_dir=records)


def test_bench_unapplied_goes_on_and_is_recorded(repo, tmp_path):
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta")
    records = tmp_path / "records"
    lm.land_pick(repo, first, records_dir=records)
    write_record(records, "bench-eu.json", second)
    landed = lm.land_pick(repo, second, records_dir=records, bench_unapplied=["0189_beta"])
    assert landed.renames == [("0189_beta", "0192_beta")]
    assert landed.bench_unapplied == ["0189_beta"]
    assert "Bench-Unapplied: 0189_beta" in sh(repo, "log", "-1", "--format=%B")
    assert_oracle(repo)


def test_a_conflict_outside_the_journal_stops_with_the_pick_in_progress(repo, tmp_path):
    sha = lease_commit(repo, "alpha", extra={"scripts/keep.sh": "echo lease\n"})
    (repo / "scripts/keep.sh").write_text("echo live\n")
    sh(repo, "commit", "-q", "-m", "live edit", "--", "scripts/keep.sh")
    with pytest.raises(lm.MigrationStopError, match=re.escape("scripts/keep.sh")):
        lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    assert "scripts/keep.sh" in sh(repo, "diff", "--name-only", "--diff-filter=U")


def test_a_dirty_index_is_refused(repo, tmp_path):
    sha = lease_commit(repo, "alpha")
    (repo / "scripts/keep.sh").write_text("dirty\n")
    sh(repo, "add", "--", "scripts/keep.sh")
    with pytest.raises(lm.MigrationStopError, match="clean"):
        lm.land_pick(repo, sha, records_dir=tmp_path / "records")


def test_the_cli_reports_and_exits(repo, tmp_path, capsys):
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta")
    records = tmp_path / "records"
    assert lm.main(["--repo", str(repo), "--records", str(records), first]) == 0
    write_record(records, "bench-eu.json", second)
    assert lm.main(["--repo", str(repo), "--records", str(records), second]) == 1
    assert "stop:" in capsys.readouterr().err
    rc = lm.main(
        ["--repo", str(repo), "--records", str(records), "--bench-unapplied", "0189_beta", second]
    )
    assert rc == 0
    out = capsys.readouterr().out
    assert "renumbered 0189_beta -> 0192_beta" in out
    assert "bench-unapplied 0189_beta" in out


# ---- #17ede5e7 (1): the renumber rewrites the old number in every path the commit adds lines to ----


def test_the_renumber_rewrites_the_old_number_in_the_commit_own_source_paths(repo, tmp_path):
    (repo / "src").mkdir()
    first = lease_commit(repo, "alpha")
    source = (
        "// migration 0189 adds the beta table\n"
        "export const TAG = '0189_beta';\n"
        "// Migration-0189 runs after 0188\n"
        "const unrelated = 10189;\n"
    )
    second = lease_commit(repo, "beta", extra={"src/beta.ts": source})
    records = tmp_path / "records"
    records.mkdir()
    lm.land_pick(repo, first, records_dir=records)
    landed = lm.land_pick(repo, second, records_dir=records)
    assert landed.renames == [("0189_beta", "0192_beta")]
    assert (repo / "src/beta.ts").read_text() == (
        "// migration 0192 adds the beta table\n"
        "export const TAG = '0192_beta';\n"
        "// Migration-0192 runs after 0188\n"
        "const unrelated = 10189;\n"
    )
    assert sh(repo, "status", "--porcelain") == ""


def test_control_a_line_the_commit_did_not_add_keeps_heads_number(repo, tmp_path):
    """Both leases add a line to one shared file; only the renumbered commit's own line moves to the new number."""
    (repo / "src").mkdir()
    base = "a\nb\nc\nd\ne\nf\n"
    (repo / "src/shared.ts").write_text(base)
    sh(repo, "add", "--", "src/shared.ts")
    sh(repo, "commit", "-q", "-m", "shared", "--", "src/shared.ts")
    first = lease_commit(repo, "alpha", extra={"src/shared.ts": base + "// migration 0189 alpha\n"})
    second = lease_commit(repo, "beta", extra={"src/shared.ts": "// migration 0189 beta\n" + base})
    records = tmp_path / "records"
    records.mkdir()
    lm.land_pick(repo, first, records_dir=records)
    lm.land_pick(repo, second, records_dir=records)
    assert (repo / "src/shared.ts").read_text() == (
        "// migration 0192 beta\n" + base + "// migration 0189 alpha\n"
    )


# ---- #17ede5e7 (2): a conflict outside the journal prints the exact commit command ----


def test_a_conflict_outside_the_journal_prints_a_commit_command_that_finishes_the_pick(
    repo, tmp_path
):
    records = tmp_path / "records"
    records.mkdir()
    lm.land_pick(repo, lease_commit(repo, "alpha"), records_dir=records)
    sh(repo, "config", "user.name", "lease writer")
    sha = lease_commit(repo, "beta", extra={"scripts/keep.sh": "echo lease\n"})
    sh(repo, "config", "user.name", "lead")
    (repo / "scripts/keep.sh").write_text("echo live\n")
    sh(repo, "commit", "-q", "-m", "live edit", "--", "scripts/keep.sh")
    with pytest.raises(lm.MigrationStopError) as stop:
        lm.land_pick(repo, sha, records_dir=records)
    text = str(stop.value)
    assert "scripts/keep.sh" in text
    assert subprocess.run(
        ["git", "rev-parse", "-q", "--verify", "CHERRY_PICK_HEAD"], cwd=str(repo), check=False
    ).returncode, "the stop names the commit command because no CHERRY_PICK_HEAD exists"
    assert (repo / "drizzle/0192_beta.sql").is_file(), "the renumber is applied before the stop"
    command = text.split("finish it with: ", 1)[1]
    (repo / "scripts/keep.sh").write_text("echo resolved\n")
    done = subprocess.run(["bash", "-c", command], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    assert sh(repo, "log", "-1", "--format=%an") == "lease writer"
    message = sh(repo, "log", "-1", "--format=%B")
    assert message.rstrip().endswith("(cherry picked from commit %s)" % sha)
    assert "Migration-Renumbered: 0189_beta -> 0192_beta" in message
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""
    assert_oracle(repo)


# ---- review e96a1b85.1 and .3: which lines are the commit's own ----


def test_an_identical_line_heads_own_copy_holds_keeps_its_number(repo, tmp_path):
    """e96a1b85.1: both leases add the same text; only the line the renumbered commit brought moves."""
    (repo / "src").mkdir()
    base = "a\nb\nc\nd\ne\nf\n"
    (repo / "src/shared.ts").write_text(base)
    sh(repo, "add", "--", "src/shared.ts")
    sh(repo, "commit", "-q", "-m", "shared", "--", "src/shared.ts")
    note = "// migration 0189 note\n"
    first = lease_commit(repo, "alpha", extra={"src/shared.ts": base + note})
    second = lease_commit(repo, "beta", extra={"src/shared.ts": note + base})
    records = tmp_path / "records"
    records.mkdir()
    lm.land_pick(repo, first, records_dir=records)
    lm.land_pick(repo, second, records_dir=records)
    assert (repo / "src/shared.ts").read_text() == (
        "// migration 0192 note\n" + base + "// migration 0189 note\n"
    )


def test_an_added_line_starting_with_plus_plus_is_still_rewritten(repo, tmp_path):
    """e96a1b85.3: `++i; // migration 0189` shows in the diff as `+++i;...`, which is not a file header."""
    (repo / "src").mkdir()
    first = lease_commit(repo, "alpha")
    second = lease_commit(repo, "beta", extra={"src/loop.c": "++i; // migration 0189\n"})
    records = tmp_path / "records"
    records.mkdir()
    lm.land_pick(repo, first, records_dir=records)
    lm.land_pick(repo, second, records_dir=records)
    assert (repo / "src/loop.c").read_text() == "++i; // migration 0192\n"


# ---- #46cc012f: the rebuilt journal is in migration-number order ----


def test_a_pick_with_a_free_number_below_the_newest_lands_in_number_order(repo, tmp_path):
    sha = lease_commit(repo, "alpha")
    lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    entries = read_journal(repo)["entries"]
    assert [e["tag"] for e in entries] == sorted(e["tag"] for e in entries)
    assert [e["idx"] for e in entries] == list(range(len(entries)))
    assert_oracle(repo)


def test_control_a_pick_above_the_newest_number_goes_last(repo, tmp_path):
    sha = lease_commit(repo, "gamma", number="0192")
    lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    entries = read_journal(repo)["entries"]
    assert entries[-1]["tag"] == "0192_gamma"
    assert [e["tag"] for e in entries] == sorted(e["tag"] for e in entries)
    assert_oracle(repo)


def test_the_oracle_flags_entries_out_of_number_order():
    entries = [
        {"idx": 0, "when": 1, "tag": "0217_b"},
        {"idx": 1, "when": 2, "tag": "0216_a"},
    ]
    found = lm.problems(entries, ["0216_a", "0217_b"])
    assert any("number order" in f for f in found)


def test_a_pick_below_the_newest_number_keeps_every_head_when(repo, tmp_path):
    """0dbe0a6a.1: raising an applied entry's `when` makes a migrated database run it again."""
    before = {e["tag"]: e["when"] for e in read_journal(repo)["entries"]}
    sha = lease_commit(repo, "alpha", when=before[max(before)] + 100)
    lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    entries = read_journal(repo)["entries"]
    assert {t: w for t, w in ((e["tag"], e["when"]) for e in entries) if t in before} == before
    picked = next(e for e in entries if e["tag"] == "0189_alpha")
    assert picked["when"] > max(before.values())
    assert_oracle(repo)


def test_the_oracle_flags_a_repeated_when_and_accepts_number_order_with_a_lower_when():
    held = [
        {"idx": 0, "when": 5, "tag": "0216_a"},
        {"idx": 1, "when": 3, "tag": "0217_b"},
    ]
    assert lm.problems(held, ["0216_a", "0217_b"]) == []
    held[1]["when"] = 5
    assert any("repeats" in f for f in lm.problems(held, ["0216_a", "0217_b"]))


def rename_commit(root, branch, old, new, message=None):
    """A commit on `branch` that moves `drizzle/<old>.sql` to `drizzle-held/`, adds `drizzle/<new>.sql` and changes the journal entry's tag in place (same idx and `when`), as private/account 1b128a95 did; returns its sha. HEAD returns to live."""
    sh(root, "switch", "-q", branch)
    (root / "drizzle-held").mkdir(exist_ok=True)
    sh(root, "mv", "--", "drizzle/%s.sql" % old, "drizzle-held/%s.sql" % old)
    (root / "drizzle" / ("%s.sql" % new)).write_text("-- %s\n" % new)
    journal = read_journal(root)
    for entry in journal["entries"]:
        if entry["tag"] == old:
            entry["tag"] = new
    (root / JOURNAL).write_text(json.dumps(journal, indent=2) + "\n")
    body = (
        message
        or "fix(account): rename %s to %s\n\nPR-TASK: 79b7e92e\nPlan-Box: none -- fixture"
        % (old, new)
    )
    # The move is staged by `git mv`; the old path no longer matches a pathspec, so the rest is added by name and the commit takes the whole index.
    sh(root, "add", "--", "drizzle/%s.sql" % new, JOURNAL)
    sh(root, "commit", "-q", "-m", body)
    sha = sh(root, "rev-parse", "HEAD")
    sh(root, "switch", "-q", "live")
    return sha


def test_a_commit_renaming_its_newest_migration_drops_the_old_entry_and_keeps_its_slot(
    repo, tmp_path
):
    """1b128a95: the renamed tag stayed in the rebuilt journal beside the new one and the oracle failed with `no file for`."""
    (tmp_path / "records").mkdir()
    first = lease_commit(repo, "drop_stripe_columns", number="0192")
    second = rename_commit(
        repo, "lease-drop_stripe_columns", "0192_drop_stripe_columns", "0192_stripe_data_cleanup"
    )
    lm.land_pick(repo, first, records_dir=tmp_path / "records")
    slot = {e["tag"]: (e["idx"], e["when"]) for e in read_journal(repo)["entries"]}[
        "0192_drop_stripe_columns"
    ]
    lm.land_pick(repo, second, records_dir=tmp_path / "records")
    entries = {e["tag"]: (e["idx"], e["when"]) for e in read_journal(repo)["entries"]}
    assert "0192_drop_stripe_columns" not in entries
    assert entries["0192_stripe_data_cleanup"] == slot
    assert (repo / "drizzle-held/0192_drop_stripe_columns.sql").is_file()
    assert_oracle(repo)


def test_a_rename_below_the_newest_number_keeps_heads_idx_and_when(repo, tmp_path):
    (tmp_path / "records").mkdir()
    before = {e["tag"]: (e["idx"], e["when"]) for e in read_journal(repo)["entries"]}
    sh(repo, "branch", "lease-rework", "live")
    sha = rename_commit(repo, "lease-rework", "0190_identity_flows", "0190_identity_rework")
    lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    entries = {e["tag"]: (e["idx"], e["when"]) for e in read_journal(repo)["entries"]}
    assert entries["0190_identity_rework"] == before["0190_identity_flows"]
    assert {t: v for t, v in entries.items() if t != "0190_identity_rework"} == {
        t: v for t, v in before.items() if t != "0190_identity_flows"
    }
    assert_oracle(repo)


def test_a_number_the_commit_frees_is_not_renumbered(repo, tmp_path):
    """1b128a95: 0232 counted as taken by HEAD although the commit itself removed it, so the new tag was planned onto 0233."""
    (tmp_path / "records").mkdir()
    first = lease_commit(repo, "drop_stripe_columns", number="0192")
    second = rename_commit(
        repo, "lease-drop_stripe_columns", "0192_drop_stripe_columns", "0192_stripe_data_cleanup"
    )
    lm.land_pick(repo, first, records_dir=tmp_path / "records")
    landed = lm.land_pick(repo, second, records_dir=tmp_path / "records")
    assert landed.renames == []
    assert "0193_stripe_data_cleanup" not in sql_tags(repo)
    assert "Migration-Renumbered" not in sh(repo, "log", "-1", "--format=%B")


def replace_commit(root, old, new, when, content):
    """A commit cut from live that deletes `drizzle/<old>.sql` with its journal entry and adds `drizzle/<new>.sql` (text `content`) with an entry at the removed entry's idx and `when` `when`; returns its sha. HEAD returns to live."""
    sh(root, "switch", "-q", "-c", "lease-%s" % new, "live")
    sh(root, "rm", "-q", "--", "drizzle/%s.sql" % old)
    (root / "drizzle" / ("%s.sql" % new)).write_text(content)
    journal = read_journal(root)
    idx = next(e["idx"] for e in journal["entries"] if e["tag"] == old)
    journal["entries"] = [e for e in journal["entries"] if e["tag"] != old]
    journal["entries"].insert(
        idx, {"idx": idx, "version": "6", "when": when, "tag": new, "breakpoints": True}
    )
    (root / JOURNAL).write_text(json.dumps(journal, indent=2) + "\n")
    sh(root, "add", "--", "drizzle/%s.sql" % new, JOURNAL)
    sh(
        root,
        "commit",
        "-q",
        "-m",
        "feat(account): replace %s with %s\n\nPR-TASK: 79b7e92e\nPlan-Box: none -- fixture"
        % (old, new),
    )
    sha = sh(root, "rev-parse", "HEAD")
    sh(root, "switch", "-q", "live")
    return sha


@pytest.mark.parametrize("offset", [100, -3], ids=["when-above-head", "when-below-head"])
def test_an_unrelated_migration_at_a_removed_entrys_idx_gets_a_fresh_when(repo, tmp_path, offset):
    """188210d2.1: a commit deleting the newest entry and adding an unrelated migration at its idx gave the new one the removed entry's applied `when`, so drizzle would skip it."""
    (tmp_path / "records").mkdir()
    newest = max(e["when"] for e in read_journal(repo)["entries"])
    sha = replace_commit(
        repo,
        "0191_owner_transfer",
        "0192_audit_log",
        newest + offset,
        "CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at INTEGER NOT NULL);\n",
    )
    lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    entries = {e["tag"]: e["when"] for e in read_journal(repo)["entries"]}
    assert "0191_owner_transfer" not in entries
    assert entries["0192_audit_log"] > newest
    assert_oracle(repo)


def test_a_git_detected_sql_rename_with_a_new_when_keeps_heads_when(repo, tmp_path):
    """The commit renames the .sql file (git's rename detection pairs it) and gives the entry a new `when`: it is the same migration, so it keeps HEAD's applied `when`."""
    (tmp_path / "records").mkdir()
    before = {e["tag"]: e["when"] for e in read_journal(repo)["entries"]}
    text = (repo / "drizzle/0190_identity_flows.sql").read_text()
    sha = replace_commit(
        repo, "0190_identity_flows", "0190_identity_rework", max(before.values()) + 50, text
    )
    lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    entries = {e["tag"]: e["when"] for e in read_journal(repo)["entries"]}
    assert entries["0190_identity_rework"] == before["0190_identity_flows"]
    assert_oracle(repo)


def test_the_plan_counts_a_removed_number_as_free():
    head = ["0191_owner_transfer", "0192_drop_stripe_columns"]
    added = ["0192_stripe_data_cleanup"]
    assert lm._plan(head, added, True, ["0192_drop_stripe_columns"]) == []
    assert lm._plan(head, added, True, []) == [
        ("0192_stripe_data_cleanup", "0193_stripe_data_cleanup")
    ]


NARROW_BODY = (
    "fix(account): hold the stripe column drop back\n"
    "\n"
    "The drop of the stripe columns moves to drizzle-held so\n"
    "that a deployed worker still reading them keeps working\n"
    "until the cleanup migration has run on every region and\n"
    "the readers are gone from the code.\n"
    "\n"
    "- first item wrapped\n"
    "- second item\n"
    "\n"
    "PR-TASK: 79b7e92e\n"
    "Plan-Box: none -- fixture with a narrow wrap\n"
)


def _r19(text):
    globals_, rules = prose_style.load_rules_file(ci_paths.repo_root())
    return [f for f in prose_style.lint_message(text, rules, globals_, "commit") if f.rule == "R19"]


def test_the_landing_message_unwraps_a_narrow_wrapped_body_and_keeps_trailers(repo, tmp_path):
    """The lease commit's narrow-wrapped body was copied into LAND_MIGRATION_MSG and the main-tree prose hook refused it (R19)."""
    sha = lease_commit(repo, "alpha", message=NARROW_BODY)
    lm.land_pick(repo, sha, records_dir=tmp_path / "records")
    body = sh(repo, "log", "-1", "--format=%B")
    assert _r19(body) == []
    lines = body.splitlines()
    assert lines[0] == "fix(account): hold the stripe column drop back"
    assert (
        "The drop of the stripe columns moves to drizzle-held so that a deployed worker still reading them "
        "keeps working until the cleanup migration has run on every region and the readers are gone from the code."
    ) in lines
    assert "- first item wrapped" in lines
    assert "- second item" in lines
    assert lines[-3:] == [
        "PR-TASK: 79b7e92e",
        "Plan-Box: none -- fixture with a narrow wrap",
        "(cherry picked from commit %s)" % sha,
    ]


def test_control_the_narrow_body_itself_fails_r19():
    assert _r19(NARROW_BODY)
