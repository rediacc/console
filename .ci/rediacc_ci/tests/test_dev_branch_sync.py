"""`./run.sh worktree sync` between the landing PR branch and the development branch (operator rulings ASKED 2026-12-05), in throwaway repositories.

The fixture is a bare origin, its clone as the main checkout on the development branch, and a linked landing tree on the landing branch bound by the landing record; the development branch is cut at the landing tip, as the two-tree loop stacks it. Every refusal has a control that copies, and every copy is read back from the branch it landed on.
"""

from __future__ import annotations

import json
import os
import pathlib

import pytest

from rediacc_ci.dev import branch_sync as bs
from rediacc_ci.dev import worktree_spike as spike

LANDING = "1205-1"
DEV = "1205-2"
GATE = "check:fixture"


@pytest.fixture(autouse=True)
def hermetic_git(tmp_path_factory, monkeypatch):
    for key, value in {
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.test",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.test",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": "/dev/null",
        "HOME": str(tmp_path_factory.mktemp("home")),
    }.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("COMMIT_POLICY_OK", raising=False)


def commit(tree, files, subject, body=""):
    for name, text in files.items():
        spike.write(tree / name, text)
        spike.must(tree, "add", "--", name)
    message = subject + ("\n\n" + body if body else "")
    spike.must(tree, "commit", "--no-gpg-sign", "-q", "-m", message)
    return spike.must(tree, "rev-parse", "HEAD")


def tip(tree, ref="HEAD"):
    return spike.must(tree, "rev-parse", ref)


class Two:
    def __init__(self, base):
        self.base = base
        self.origin = base / "origin.git"
        self.main = base / "main"
        self.landing = base / "landing"
        spike.must(base, "init", "-q", "--bare", "-b", "main", str(self.origin))
        spike.must(base, "clone", "-q", str(self.origin), str(self.main))
        spike.must(self.main, "checkout", "-q", "-B", "main")
        registry = {"artifacts": [{"id": "gen", "outputs": ["gen/**"]}]}
        commit(
            self.main,
            {
                "code.txt": "one\ntwo\nthree\n",
                "other.txt": "a\n",
                "src/a.txt": "broken\n",
                ".ci/config/generated-artifacts.json": json.dumps(registry) + "\n",
                ".gitignore": ".ci/cache/\n",
            },
            "chore: seed",
        )
        spike.must(self.main, "push", "-q", "origin", "main")
        spike.must(self.main, "worktree", "add", "-q", "-b", LANDING, str(self.landing), "main")
        spike.must(self.main, "checkout", "-q", "-b", DEV, LANDING)
        policy = spike.load_commit_policy()
        policy.write_landing_record(str(self.main), str(self.landing), LANDING)

    def world(self):
        return bs.world(self.main)

    def rows(self, **kw):
        return bs.to_dev_rows(self.world(), fresh=True, **kw)

    def receipt(self, head, verdict, finished, globs=("src/**",)):
        folder = self.main / bs.RECEIPTS_REL
        folder.mkdir(parents=True, exist_ok=True)
        doc = {
            "head": head,
            "finishedAt": finished,
            "failed": [] if verdict == "ok" else [GATE],
            "gates": {GATE: {"verdict": verdict, "inputs": {"globs": list(globs), "files": []}}},
        }
        (folder / ("%s.json" % finished)).write_text(json.dumps(doc), encoding="utf-8")


@pytest.fixture
def two(tmp_path):
    return Two(tmp_path)


def by_sha(rows):
    return {r.sha: r for r in rows}


def no_pr(_w):
    return None, ""


def pr_open(_w):
    return 7, ""


def gh_down(_args, _cwd):
    return 1, ""


# ---- (a) status and its filters ----------------------------------------------


def test_nothing_pending_reads_clean(two, capsys):
    """Silent control: the development branch holds the landing tip, so nothing waits and the floor stays quiet."""
    state = bs.status(two.main, pr_reader=no_pr, gh=gh_down)
    out = capsys.readouterr().out
    assert state == "clean"
    assert "to dev: 0 to copy" in out
    assert "no open PR on %s" % LANDING in out
    assert bs.floor_state(two.main) == ("", "")


def test_a_landing_commit_is_pending_for_dev(two):
    sha = commit(two.landing, {"other.txt": "b\n"}, "fix: landing repair")
    rows = two.rows()
    assert [(r.sha, r.verdict) for r in rows] == [(sha, bs.COPY)]
    assert rows[0].copy == ("other.txt",)
    state, line = bs.floor_state(two.main)
    assert state == bs.S_PENDING
    assert "worktree sync --to dev" in line


def test_a_patch_equal_commit_on_dev_is_present(two):
    sha = commit(two.landing, {"other.txt": "b\n"}, "fix: landing repair")
    commit(two.main, {"other.txt": "b\n"}, "fix: the same repair made on dev")
    row = by_sha(two.rows())[sha]
    assert row.verdict == bs.PRESENT
    assert "patch-equivalent" in row.reason


def test_a_dev_commit_naming_the_landing_sha_makes_it_present(two):
    sha = commit(two.landing, {"code.txt": "one\nTWO\nthree\n"}, "fix: landing repair")
    commit(
        two.main,
        {"code.txt": "ONE\nTWO\nthree\n"},
        "fix: ported by hand",
        "%s: %s" % (bs.SYNCED_KEY, sha),
    )
    row = by_sha(two.rows())[sha]
    assert row.verdict == bs.PRESENT
    assert "names it" in row.reason


def test_plan_work_never_syncs_and_a_none_box_does(two):
    plan = commit(
        two.landing,
        {"other.txt": "b\n"},
        "feat: plan work",
        "Plan-Box: PLAN-x.md#abcd1234 clauses=all",
    )
    none = commit(
        two.landing,
        {"code.txt": "one\ntwo\nTHREE\n"},
        "fix: ruling work",
        "Plan-Box: none -- operator ruling",
    )
    rows = by_sha(two.rows())
    assert rows[plan].verdict == bs.PLAN
    assert "PLAN-x.md#abcd1234" in rows[plan].reason
    assert rows[none].verdict == bs.COPY


def test_records_generated_outputs_never_copy(two):
    rec = commit(two.landing, {"agent/reviews/x.md": "r\n"}, "chore(reviews): record")
    gen = commit(two.landing, {"gen/out.json": "{}\n"}, "chore: regenerate")
    mixed = commit(
        two.landing,
        {"other.txt": "b\n", "agent/plans/PLAN-x.md": "p\n", "gen/out.json": "{1}\n"},
        "fix: code with its record and output",
    )
    rows = by_sha(two.rows())
    assert rows[rec].verdict == bs.RECORD
    assert rows[gen].verdict == bs.RECORD
    assert "generated" in rows[gen].reason
    assert rows[mixed].verdict == bs.COPY
    assert rows[mixed].copy == ("other.txt",)
    assert set(rows[mixed].drop) == {"agent/plans/PLAN-x.md", "gen/out.json"}


def test_a_main_hotfix_reaches_dev_and_other_main_commits_do_not(two):
    spike.must(two.landing, "checkout", "-q", "--detach", "origin/main")
    hot = commit(two.landing, {"other.txt": "hot\n"}, "fix: main red [hotfix]")
    plain = commit(two.landing, {"code.txt": "x\ntwo\nthree\n"}, "chore: unrelated main commit")
    spike.must(two.landing, "push", "-q", "origin", "HEAD:main")
    spike.must(two.main, "fetch", "-q", "origin")
    spike.must(two.landing, "checkout", "-q", LANDING)
    rows = by_sha(two.rows())
    assert rows[hot].verdict == bs.COPY
    assert rows[hot].source == "main"
    assert plain not in rows


# ---- (b) the dry trial, its cache and the floor states ------------------------


def test_a_conflict_names_the_writer_and_leaves_the_rest_untried(two):
    first = commit(
        two.landing,
        {"code.txt": "one\nLANDING\nthree\n"},
        "fix: landing edit",
        "Writer-Agent: agent-abc123",
    )
    second = commit(two.landing, {"other.txt": "b\n"}, "fix: later landing edit")
    commit(two.main, {"code.txt": "one\nDEV\nthree\n"}, "feat: dev edit")
    rows = by_sha(two.rows())
    assert rows[first].verdict == bs.CONFLICT
    assert rows[first].conflict == ("code.txt",)
    assert rows[second].verdict == bs.UNTRIED
    state, line = bs.floor_state(two.main)
    assert state == bs.S_CONFLICT
    assert "agent-abc123" in line
    assert "%s: %s" % (bs.SYNCED_KEY, first) in line
    assert "Plan-Box: none -- branch-sync port of landing %s" % first[:12] in line


def test_a_commit_building_on_an_earlier_pending_one_trials_clean(two):
    """Control for the chained trial: the second commit edits a line the first added, so alone it would conflict."""
    commit(two.landing, {"code.txt": "one\ntwo\nthree\nfour\n"}, "fix: add four")
    commit(two.landing, {"code.txt": "one\ntwo\nthree\nFOUR\n"}, "fix: shout four")
    assert [r.verdict for r in two.rows()] == [bs.COPY, bs.COPY]


def test_the_trial_is_cached_per_tip_triple(two, monkeypatch):
    commit(two.landing, {"other.txt": "b\n"}, "fix: landing repair")
    assert bs.floor_state(two.main)[0] == bs.S_PENDING

    def boom(*_a, **_k):
        raise AssertionError("the cache was not read")

    monkeypatch.setattr(bs, "pending_to_dev", boom)
    assert bs.floor_state(two.main)[0] == bs.S_PENDING
    # New tips miss the cache, so the pending set is computed again.
    commit(two.landing, {"code.txt": "one\ntwo\nthree\nfour\n"}, "fix: another")
    with pytest.raises(AssertionError, match="cache was not read"):
        bs.floor_state(two.main)


def test_the_floor_names_a_dev_fix_for_a_red_landing_gate(two):
    red_head = tip(two.main)
    two.receipt(red_head, "fail", "2026-12-05T01")
    fix = commit(two.main, {"src/a.txt": "fixed\n"}, "fix(src): repair the red gate")
    commit(two.main, {"other.txt": "dev\n"}, "feat: unrelated dev work")
    two.receipt(tip(two.main), "ok", "2026-12-05T02")
    assert bs.floor_state(two.main) == ("", "")
    state, line = bs.floor_state(two.main, red_gates={GATE})
    assert state == bs.S_NEEDED
    assert "sync --to landing %s" % fix[:12] in line


def test_no_landing_record_is_quiet(two):
    record = (
        pathlib.Path(
            spike.must(two.main, "rev-parse", "--path-format=absolute", "--git-common-dir")
        )
        / "rediacc-landing.json"
    )
    record.unlink()
    notes: list[str] = []
    assert bs.floor_state(two.main, note=notes.append) == ("", "")
    assert any("no landing record" in n for n in notes)


# ---- (c) landing -> dev under the land lock ----------------------------------


def test_sync_to_dev_copies_in_x_form_and_then_reads_present(two):
    sha = commit(
        two.landing,
        {"other.txt": "b\n", "agent/reviews/r.md": "r\n"},
        "fix: landing repair",
        "PR-TASK: 29d3123a",
    )
    spike.write(two.main / "code.txt", "one\ntwo\nthree\nuncommitted\n")
    lines: list[str] = []
    copied, conflict = bs.sync_to_dev(two.main, emit=lines.append, note=lines.append)
    assert conflict is None
    assert len(copied) == 1
    message = spike.must(two.main, "log", "-1", "--format=%B")
    assert "(cherry picked from commit %s)" % sha in message
    assert "PR-TASK: 29d3123a" in message
    files = spike.must(two.main, "show", "--name-only", "--format=", "HEAD").split()
    assert files == ["other.txt"]
    assert (two.main / "code.txt").read_text(encoding="utf-8").endswith("uncommitted\n")
    assert any(ln.startswith("step pick %s" % sha[:12]) for ln in lines)
    assert by_sha(two.rows())[sha].verdict == bs.PRESENT


def test_sync_to_dev_refuses_a_dirty_path_it_would_touch(two):
    commit(two.landing, {"other.txt": "b\n"}, "fix: landing repair")
    spike.write(two.main / "other.txt", "someone else's work\n")
    before = tip(two.main)
    with pytest.raises(bs.SyncRefusedError, match="dirty overlap"):
        bs.sync_to_dev(two.main, emit=lambda _l: None, note=lambda _l: None)
    assert tip(two.main) == before
    assert (two.main / "other.txt").read_text(encoding="utf-8") == "someone else's work\n"


def test_sync_to_dev_copies_the_clean_prefix_and_stops_at_the_conflict(two):
    clean = commit(two.landing, {"other.txt": "b\n"}, "fix: clean")
    bad = commit(two.landing, {"code.txt": "one\nLANDING\nthree\n"}, "fix: conflicting")
    commit(two.main, {"code.txt": "one\nDEV\nthree\n"}, "feat: dev edit")
    copied, conflict = bs.sync_to_dev(two.main, emit=lambda _l: None, note=lambda _l: None)
    assert len(copied) == 1
    assert conflict is not None
    assert conflict.sha == bad
    assert spike.must(two.main, "status", "--porcelain", "--untracked-files=no") == ""
    assert "(cherry picked from commit %s)" % clean in spike.must(
        two.main, "log", "-1", "--format=%B"
    )


def test_sync_to_dev_refuses_while_another_land_holds_the_lock(two):
    commit(two.landing, {"other.txt": "b\n"}, "fix: landing repair")
    common = pathlib.Path(
        spike.must(two.main, "rev-parse", "--path-format=absolute", "--git-common-dir")
    )
    (common / "rediacc-land.lock").write_text("%d land\n" % os.getpid(), encoding="utf-8")
    before = tip(two.main)
    with pytest.raises(bs.SyncRefusedError, match="land lock is held"):
        bs.sync_to_dev(two.main, emit=lambda _l: None, note=lambda _l: None)
    assert tip(two.main) == before


def test_sync_to_dev_inside_a_land_does_not_take_the_lock_again(two):
    commit(two.landing, {"other.txt": "b\n"}, "fix: landing repair")
    common = pathlib.Path(
        spike.must(two.main, "rev-parse", "--path-format=absolute", "--git-common-dir")
    )
    (common / "rediacc-land.lock").write_text("%d land\n" % os.getpid(), encoding="utf-8")
    copied, _conflict = bs.sync_to_dev(
        two.main, emit=lambda _l: None, note=lambda _l: None, held=True
    )
    assert len(copied) == 1


# ---- (d) dev -> landing for a red --------------------------------------------


def _red_fix(two, subject="fix(src): repair the red gate"):
    two.receipt(tip(two.main), "fail", "2026-12-05T01")
    fix = commit(
        two.main, {"src/a.txt": "fixed\n"}, subject, "PR-TASK: 29d3123a\nPlan-Box: none -- red fix"
    )
    commit(two.main, {"other.txt": "dev\n"}, "feat: unrelated dev work")
    two.receipt(tip(two.main), "ok", "2026-12-05T02")
    return fix


def test_sync_to_landing_copies_the_fix_with_synced_from(two):
    fix = _red_fix(two)
    lines: list[str] = []
    copied = bs.sync_to_landing(
        two.main,
        fix[:12],
        gates=[GATE],
        emit=lines.append,
        note=lines.append,
        pr_reader=pr_open,
        gh=gh_down,
    )
    assert len(copied) == 1
    message = spike.must(two.landing, "log", "-1", "--format=%B")
    assert "%s: %s" % (bs.SYNCED_KEY, fix) in message
    assert spike.must(two.landing, "show", "--name-only", "--format=", "HEAD").split() == [
        "src/a.txt"
    ]
    assert any(ln.startswith("next: push %s" % LANDING) for ln in lines)
    assert any("CI was not read" in ln for ln in lines)
    # The copy never comes back down: it names a development commit.
    assert by_sha(two.rows())[copied[0]].verdict == bs.PRESENT


def test_sync_to_landing_takes_a_single_candidate_without_a_sha(two):
    fix = _red_fix(two)
    copied = bs.sync_to_landing(
        two.main,
        gates=[GATE],
        emit=lambda _l: None,
        note=lambda _l: None,
        pr_reader=pr_open,
        gh=gh_down,
    )
    assert fix in spike.must(two.landing, "log", "-1", "--format=%B", copied[0])


@pytest.mark.parametrize(
    ("case", "match"),
    [
        ("unrelated", "fixed no red gate"),
        ("plan", "plan work"),
        ("no-pr", "no open PR"),
        ("no-red", "no red gate"),
        ("freeze", "PR freeze refuses"),
    ],
)
def test_sync_to_landing_refuses_by_name(two, case, match):
    fix = _red_fix(
        two,
        "feat(src): repair as a feature" if case == "freeze" else "fix(src): repair the red gate",
    )
    sha = fix
    if case == "unrelated":
        sha = spike.must(two.main, "rev-parse", "HEAD")
    if case == "plan":
        sha = commit(
            two.main,
            {"src/a.txt": "planned\n"},
            "fix: plan",
            "Plan-Box: PLAN-x.md#abcd1234 clauses=all",
        )
    gates = [] if case == "no-red" else [GATE]
    reader = no_pr if case == "no-pr" else pr_open
    before = tip(two.landing)
    with pytest.raises(bs.SyncRefusedError, match=match):
        bs.sync_to_landing(
            two.main,
            sha,
            gates=gates,
            emit=lambda _l: None,
            note=lambda _l: None,
            pr_reader=reader,
            gh=gh_down,
        )
    assert tip(two.landing) == before


def test_status_lists_the_red_fix_and_a_hotfix_for_landing(two, capsys):
    fix = _red_fix(two)
    state = bs.status(two.main, gates=[GATE], pr_reader=pr_open, gh=gh_down)
    out = capsys.readouterr().out
    assert state == bs.S_NEEDED
    assert "PR #7 open; red gates: %s" % GATE in out
    assert fix[:12] in out


def test_github_red_steps_map_to_gate_ids(two):
    w = two.world()

    def gh(args, _cwd):
        if args[:2] == ["run", "list"]:
            return 0, json.dumps(
                [
                    {"databaseId": 5, "conclusion": "failure"},
                    {"databaseId": 6, "conclusion": "success"},
                ]
            )
        assert args[:3] == ["run", "view", "5"]
        return 0, json.dumps(
            {
                "jobs": [
                    {
                        "steps": [
                            {"name": "Format", "conclusion": "failure"},
                            {"name": "Lint", "conclusion": "success"},
                        ]
                    }
                ]
            }
        )

    gates, problem = bs.github_red_gates(w, gh)
    assert problem == ""
    assert "check:format" in gates
    assert "check:lint" not in gates
    assert bs.github_red_gates(w, gh_down) == (set(), "gh run list failed (rc 1)")


# ---- the verb -----------------------------------------------------------------


@pytest.mark.parametrize(
    "argv",
    [
        ["--to"],
        ["--to", "main"],
        ["--status", "--to", "dev"],
        ["abc"],
        ["--bogus"],
        ["--to", "dev", "a", "b"],
    ],
)
def test_bad_arguments_exit_2(argv, capsys):
    assert bs.cmd_sync(argv) == 2
    assert "sync: " in capsys.readouterr().err


def test_status_through_the_verb_is_read_only(two, monkeypatch, capsys):
    commit(two.landing, {"other.txt": "b\n"}, "fix: landing repair")
    monkeypatch.chdir(two.main)
    monkeypatch.setattr(bs, "_default_pr", no_pr)
    before = (tip(two.main), tip(two.landing), spike.must(two.main, "status", "--porcelain"))
    assert bs.cmd_sync(["--status"]) == 0
    assert "state: %s" % bs.S_PENDING in capsys.readouterr().out
    assert (
        tip(two.main),
        tip(two.landing),
        spike.must(two.main, "status", "--porcelain"),
    ) == before


# ---- the land tail ------------------------------------------------------------


def test_land_tail_copies_after_a_landing_land_and_skips_any_other_tree(two):
    sha = commit(two.landing, {"other.txt": "b\n"}, "fix: landed in the landing tree")
    lines: list[str] = []
    assert bs.land_tail(two.main, lines.append) == 0
    assert lines == []
    assert tip(two.main, "HEAD~0") == tip(two.landing, "%s~1" % LANDING)
    assert bs.land_tail(two.landing, lines.append) == 0
    assert "(cherry picked from commit %s)" % sha in spike.must(
        two.main, "log", "-1", "--format=%B"
    )
    assert lines[-1] == "note: sync-to-dev copied 1 landed commit(s) to the development branch"
    assert bs.is_landing(two.landing)
    assert not bs.is_landing(two.main)


def test_land_tail_names_a_conflict_and_fails_its_step(two):
    commit(
        two.landing,
        {"code.txt": "one\nLANDING\nthree\n"},
        "fix: conflicting",
        "Writer-Agent: agent-77",
    )
    commit(two.main, {"code.txt": "one\nDEV\nthree\n"}, "feat: dev edit")
    lines: list[str] = []
    assert bs.land_tail(two.landing, lines.append) == 1
    assert any(ln.startswith("stop: conflict") and "agent-77" in ln for ln in lines)
