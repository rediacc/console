"""The UNLANDED LEASE block and its rows print the ready `land --queue <id>... --me <me>` line (PLAN-landing-all.md D5 and D2, box MS1; the queue since operator ruling ASKED:2026-12-09T13:53Z).

Each blocking row names its commit count, the resolver classes `land --all` is predicted to use for the paths its commits touch (read from .ci/config/land-resolvers.json through land_resolvers' own table), and the one command that lands it. The held variants (vm:check, release, drill, staged index, unpushed receipt) render the same rows. `CLI_PLANTICK_WROTE` names one combined commit, agent/plans/QUEUE.md included.
"""

from __future__ import annotations

import os
import pathlib
import subprocess

import pytest

from rediacc_hooks.tests import wlfix

W = wlfix.import_wl("wl_worktrees")
M = wlfix.import_wl("worklist_messages")

ROOT = pathlib.Path(__file__).resolve().parents[3]
ME = "deadbeef"
TS = "packages/cli/src/commands/x.ts"
JOURNAL = "drizzle/meta/_journal.json"


def _row(lease_id, commits, classes=("identical", "unmatched"), dirty=0):
    return {
        "id": lease_id,
        "path": "/tmp/leases/%s" % lease_id,
        "dirty": dirty,
        "commits": commits,
        "classes": list(classes),
    }


def _got(*rows):
    return {"unlanded": list(rows), "armed": []}


def test_two_unlanded_leases_render_both_ready_lines_with_the_session_prefix():
    got = _got(
        _row("agent-aaaa1111", {".": ["a" * 40, "b" * 40]}),
        _row("agent-bbbb2222", {"private/account": ["c" * 40]}),
    )
    text = W.unlanded_lines(got, ME)
    assert (
        text.count("./run.sh worktree land --queue agent-aaaa1111 agent-bbbb2222 --me deadbeef")
        == 1
    ), text
    assert "agent-aaaa1111 (" in text, text
    assert "agent-bbbb2222 (" in text, text
    assert "worktree land agent-" not in text, "one line per lease is retired"
    assert "2 unlanded commit(s)" in text, text
    assert "1 unlanded commit(s)" in text, text
    assert "resolver classes: identical, unmatched" in text, text


def test_the_block_names_the_all_routine_and_the_dry_reading():
    got = _got(_row("agent-aaaa1111", {".": ["a" * 40]}))
    block = M.V_WORKTREE_UNLANDED % (1, W.unlanded_lines(got, ME))
    assert "UNLANDED LEASE: 1 finished lease tree(s)" in block
    assert "./run.sh worktree land --queue agent-aaaa1111 --me deadbeef" in block
    assert "land --queue <id>... --me <me>" in block
    assert "dry reading" in block
    assert "through the lines `land` prints" not in block, "the print-and-pick routine is retired"


def test_a_lease_touching_a_ts_and_a_journal_predicts_identical_drizzle_journal_unmatched():
    classes = W.resolver_classes(ROOT, {".": [TS], "private/account": [JOURNAL]})
    assert classes == ["identical", "drizzle-journal", "unmatched"], classes


def test_control_a_journal_alone_predicts_no_unmatched_class():
    """Control: `unmatched` comes from the `.ts`, not from the journal, so the case above can fail."""
    assert W.resolver_classes(ROOT, {"private/account": [JOURNAL]}) == [
        "identical",
        "drizzle-journal",
    ]
    assert W.resolver_classes(ROOT, {".": [TS]}) == ["identical", "unmatched"]


def test_no_paths_predict_no_class_and_an_unreadable_table_says_so(tmp_path):
    assert W.resolver_classes(ROOT, {}) == []
    assert W.resolver_classes(tmp_path, {".": [TS]}) == ["unread"]


@pytest.mark.parametrize(
    "template",
    ["N_WORKTREE_VMCHECK", "N_WORKTREE_RELEASE", "N_WORKTREE_DRILL", "N_WORKTREE_RECEIPT"],
)
def test_the_held_and_receipt_variants_still_render_the_ready_line(template):
    got = _got(_row("agent-aaaa1111", {".": ["a" * 40]}))
    text = getattr(M, template) % W.unlanded_lines(got, ME)
    assert text.startswith("UNLANDED LEASE, held"), text
    assert "./run.sh worktree land --queue agent-aaaa1111 --me deadbeef" in text, text
    assert "agent-aaaa1111 (" in text, text


def test_the_staged_hold_still_renders_the_ready_line():
    got = _got(_row("agent-aaaa1111", {".": ["a" * 40]}))
    text = M.N_WORKTREE_STAGED % (1, "a.txt", W.unlanded_lines(got, ME))
    assert "./run.sh worktree land --queue agent-aaaa1111 --me deadbeef" in text, text
    assert "agent-aaaa1111 (" in text, text


def test_a_dirty_only_lease_still_names_its_ready_line():
    got = _got(_row("agent-cccc3333", {}, classes=(), dirty=2))
    text = W.unlanded_lines(got, ME)
    assert "2 dirty path(s); 0 unlanded commit(s)" in text, text
    assert "resolver classes: none" in text, text
    assert "worktree land --queue agent-cccc3333" not in text, (
        "the queue refuses a lease with no commit"
    )
    assert "commit in the lease, then queue it" in text, text
    assert "agent-cccc3333 (" in text, text


def test_the_plan_tick_text_lists_all_five_paths_in_one_commit():
    text = M.CLI_PLANTICK_WROTE % {
        "rel": "agent/plans/PLAN-x.md",
        "ledger": "agent/ledgers/plan-boxes.json",
        "index": "agent/INDEX.md",
        "investigation": "agent/ledgers/investigation.jsonl",
        "note": "n",
    }
    add = [ln for ln in text.splitlines() if ln.strip().startswith("git add")]
    assert len(add) == 1, text
    for path in (
        "agent/plans/PLAN-x.md",
        "agent/ledgers/plan-boxes.json",
        "agent/INDEX.md",
        "agent/ledgers/investigation.jsonl",
        "agent/plans/QUEUE.md",
    ):
        assert path in add[0], (path, add[0])
    assert "FIVE files" in text
    assert "one combined commit" in text


# --------------------------------------------------------------------------- figures() reads the touched paths


def _git(repo, *args):
    env = dict(
        os.environ,
        GIT_AUTHOR_NAME="Fixture",
        GIT_AUTHOR_EMAIL="fixture@example.invalid",
        GIT_COMMITTER_NAME="Fixture",
        GIT_COMMITTER_EMAIL="fixture@example.invalid",
        GIT_CONFIG_GLOBAL="/dev/null",
        GIT_CONFIG_SYSTEM="/dev/null",
    )
    return subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, text=True, check=True, env=env
    ).stdout.strip()


def test_figures_records_the_paths_the_unlanded_commits_touch(tmp_path):
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-q", "--initial-branch=main")
    (repo / "seed.txt").write_text("seed\n", encoding="utf-8")
    _git(repo, "add", "seed.txt")
    _git(repo, "commit", "-q", "-m", "seed")
    tip = _git(repo, "rev-parse", "HEAD")
    for rel in (TS, JOURNAL):
        path = repo / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("x\n", encoding="utf-8")
        _git(repo, "add", rel)
        _git(repo, "commit", "-q", "-m", "touch %s" % rel)
    head = _git(repo, "rev-parse", "HEAD")
    entry = W.figures({".": {"path": str(repo), "head": head}}, {".": tip}, {}, {})
    assert len(entry["commits"]["."]) == 2, entry
    assert entry["paths"] == {".": sorted([TS, JOURNAL])}, entry
