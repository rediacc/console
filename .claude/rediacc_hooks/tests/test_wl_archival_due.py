"""The archival lead time (agent/plans/PLAN-stop-hook-retro-20261117.md R20261117.7).

`check:ci-agent-session-archival` reds on a per-commit review directory once its branch merged more than the retention (14 days) ago, on whichever PR runs it next. `agent_session_archival.due_soon_reviews` names the directories that will be due within 48 hours, and the Stop hook queues them as the advise-only `archival-due-soon`. Each case has a control that must stay silent: a directory not yet near the limit, one already due (the gate's own finding, never the advisory), the current branch and an unmerged one.
"""

from __future__ import annotations

import ast
import inspect
import os
import subprocess
import textwrap
from typing import Any

import pytest
from rediacc_ci.quality import agent_session_archival as ASA

from rediacc_hooks.tests import wlfix

CK = wlfix.import_wl("wl_checks")
EFFORT = wlfix.import_wl("wl_effort")

DAY = 86400.0
NOW = 1_800_000_000.0
RETENTION = 14.0


def review(branch, days_ago):
    return ASA.ReviewDir(branch, None if days_ago is None else NOW - days_ago * DAY)


def soon(dirs, current="work"):
    return ASA.due_soon_reviews(dirs, retention_days=RETENTION, now=NOW, current=current)


def test_a_directory_merged_12_5_days_ago_is_due_soon_and_the_gate_stays_green():
    dirs = [review("old-pr", 12.5)]
    assert [d.branch for d in soon(dirs)] == ["old-pr"]
    rows = ASA.due_soon_rows(dirs, retention_days=RETENTION, now=NOW, current="work")
    assert rows == ["agent/reviews/old-pr/ merged 12.5 days ago, due in 36.0 h"]
    # The gate's own finding is silent at 12.5 days: the advisory is a lead time, not a failure.
    assert ASA.finding_s2(dirs, retention_days=RETENTION, now=NOW, current="work") == []


def test_a_directory_merged_14_1_days_ago_is_the_gates_finding_and_no_advisory():
    dirs = [review("old-pr", 14.1)]
    assert soon(dirs) == []
    assert ASA.due_soon_rows(dirs, retention_days=RETENTION, now=NOW, current="work") == []
    found = ASA.finding_s2(dirs, retention_days=RETENTION, now=NOW, current="work")
    assert [f.code for f in found] == ["S2"]


@pytest.mark.parametrize("days_ago", [0.0, 5.0, 11.9])
def test_a_directory_not_yet_within_two_days_of_the_limit_is_silent(days_ago):
    assert soon([review("fresh", days_ago)]) == []


def test_the_window_edges_are_two_days_before_the_limit_and_the_limit_itself():
    assert [d.branch for d in soon([review("edge-in", 12.0)])] == ["edge-in"]
    assert [d.branch for d in soon([review("edge-out", 14.0)])] == ["edge-out"]
    assert soon([review("past", 14.0 + 1 / 86400)]) == []


def test_the_current_branch_and_an_unmerged_branch_are_never_due_soon():
    assert soon([review("work", 13.0)]) == []
    assert soon([review("never-merged", None)]) == []


def test_due_soon_and_due_never_name_the_same_directory():
    dirs = [review("a", 12.2), review("b", 13.9), review("c", 14.5), review("d", 3.0)]
    soon_names = {d.branch for d in soon(dirs)}
    due_names = {
        d.branch for d in ASA.due_reviews(dirs, retention_days=RETENTION, now=NOW, current="work")
    }
    assert soon_names == {"a", "b"}
    assert due_names == {"c"}
    assert soon_names.isdisjoint(due_names)


# ---- the hook's reading, over a real repository ---------------------------------------------------


def commit(repo, branch, days_ago):
    """One tracked review file for `branch`, committed `days_ago` days before NOW."""
    folder = repo / "agent" / "reviews" / branch
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "one.md").write_text("# review\n", encoding="utf-8")
    stamp = "%d +0000" % int(NOW - days_ago * DAY)
    env = {
        **os.environ,
        "GIT_AUTHOR_DATE": stamp,
        "GIT_COMMITTER_DATE": stamp,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_SYSTEM": os.devnull,
    }
    for cmd in (
        ["add", "--", "agent/reviews/%s/one.md" % branch],
        ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", branch],
    ):
        subprocess.run(["git", "-C", str(repo), *cmd], check=True, capture_output=True, env=env)


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "repo"
    root.mkdir()
    subprocess.run(
        ["git", "-C", str(root), "init", "-q", "-b", "work"], check=True, capture_output=True
    )
    return root


def test_the_hook_names_a_directory_due_within_two_days(repo):
    commit(repo, "old-pr", 13.0)
    asked = []

    def merged(branch):
        asked.append(branch)
        return NOW - 12.5 * DAY

    text = CK.archival_due_soon_text(repo, NOW, merged_at=merged, retention_days=RETENTION)
    assert "ARCHIVAL DUE SOON: 1 per-commit review directory(ies)" in text
    assert "agent/reviews/old-pr/ merged 12.5 days ago, due in 36.0 h" in text
    assert "check_agent_session_archival.py --prune-reviews --write" in text
    assert asked == ["old-pr"]


def test_the_hook_is_silent_once_the_directory_is_due_and_the_gate_owns_it(repo):
    commit(repo, "old-pr", 15.0)
    text = CK.archival_due_soon_text(
        repo, NOW, merged_at=lambda _b: NOW - 14.1 * DAY, retention_days=RETENTION
    )
    assert text == ""


def test_a_branch_with_a_recent_review_commit_is_not_asked_about_at_all(repo):
    commit(repo, "recent", 2.0)

    def merged(branch):
        raise AssertionError("asked GitHub about %s" % branch)

    assert CK.archival_due_soon_text(repo, NOW, merged_at=merged, retention_days=RETENTION) == ""


def test_an_unmerged_branch_and_an_unreadable_oracle_are_no_advisory(repo):
    commit(repo, "open-pr", 13.0)
    assert (
        CK.archival_due_soon_text(repo, NOW, merged_at=lambda _b: None, retention_days=RETENTION)
        == ""
    )


def test_the_answer_is_cached_for_its_window_and_asked_again_after_it(repo, monkeypatch):
    calls = []

    def fake(_root, now=None, **_kw):
        calls.append(now)
        return "ARCHIVAL DUE SOON: 1 stub"

    monkeypatch.setattr(CK, "archival_due_soon_text", fake)
    doc: dict = {}
    assert CK.archival_due_soon_cached(repo, doc, NOW) == "ARCHIVAL DUE SOON: 1 stub"
    assert CK.archival_due_soon_cached(repo, doc, NOW + 60) == "ARCHIVAL DUE SOON: 1 stub"
    assert calls == [NOW]
    CK.archival_due_soon_cached(repo, doc, NOW + CK.ARCHIVAL_DUE_TTL_S + 1)
    assert len(calls) == 2


def test_a_failed_lookup_is_named_and_cached_only_for_the_retry_window(repo):
    """Review 6694bec7.1: a transient `gh` failure used to read as `no merge`, and the empty answer was cached for 6 hours."""
    commit(repo, "old-pr", 13.0)

    def broken(_branch):
        raise CK.ArchivalLookupError("gh pr list exited 1: rate limited")

    doc: dict = {}
    failed: list = []
    text = CK.archival_due_soon_text(
        repo, NOW, merged_at=broken, retention_days=RETENTION, failed=failed
    )
    assert failed == ["old-pr"]
    assert "old-pr" in text
    assert "rate limited" in text
    assert "ARCHIVAL DUE SOON: 1" not in text
    # Through the cache: the failure is kept only for the short retry window, never the 6 h answer window.
    CK.archival_due_soon_cached(repo, doc, NOW, merged_at=broken, retention_days=RETENTION)
    assert doc["archival_due"]["ttl"] == CK.ARCHIVAL_RETRY_TTL_S < CK.ARCHIVAL_DUE_TTL_S


def test_a_failed_lookup_is_not_asked_again_at_every_stop_but_is_retried_after_its_window(repo):
    """Review 7be0ff0e.1: with GitHub down, each stop used to re-run `gh pr list` per stale branch (20 s timeout each)."""
    commit(repo, "old-pr", 13.0)
    asked = []

    def broken(branch):
        asked.append(branch)
        raise CK.ArchivalLookupError("gh pr list exited 1: rate limited")

    doc: dict = {}
    seams = {"merged_at": broken, "retention_days": RETENTION}
    first = CK.archival_due_soon_cached(repo, doc, NOW, **seams)
    again = CK.archival_due_soon_cached(repo, doc, NOW + 60, **seams)
    assert asked == ["old-pr"], "the second stop inside the retry window reused the answer"
    assert again == first
    CK.archival_due_soon_cached(repo, doc, NOW + CK.ARCHIVAL_RETRY_TTL_S + 1, **seams)
    assert asked == ["old-pr", "old-pr"], "the lookup is retried once the retry window passed"


def test_control_a_successful_empty_lookup_is_still_cached(repo):
    commit(repo, "open-pr", 13.0)
    doc: dict = {}
    CK.archival_due_soon_cached(repo, doc, NOW, merged_at=lambda _b: None, retention_days=RETENTION)
    assert doc["archival_due"] == {"at": NOW, "text": ""}


def test_the_default_lookup_raises_on_a_gh_failure_and_not_on_no_merge(monkeypatch):
    def run(rc, out):
        return lambda *_a, **_k: subprocess.CompletedProcess([], rc, out, "boom")

    monkeypatch.setattr(subprocess, "run", run(1, ""))
    with pytest.raises(CK.ArchivalLookupError) as raised:
        CK._archival_merged_at("b")
    # Review 7be0ff0e.2: an ImportError of GH_REPO is wrapped into the same class, so the cause is asserted, not the class alone.
    assert raised.value.__cause__ is None, (
        "raised by the gh failure branch, not a wrapped exception"
    )
    assert "ImportError" not in str(raised.value)
    monkeypatch.setattr(subprocess, "run", run(0, "[]"))
    assert CK._archival_merged_at("b") is None


@pytest.mark.parametrize(
    "exc", [subprocess.TimeoutExpired(["gh"], 30), OSError("gh vanished"), ValueError("x")]
)
def test_a_lookup_that_raises_past_the_wrapper_is_still_an_archival_lookup_error(monkeypatch, exc):
    """Review 7e40ce07.1: a `wl_gh.call` that raises a timeout or a spawn error is "GitHub cannot say", never an exception that aborts the stop."""
    gh = wlfix.import_wl("wl_gh")

    def boom(*_a, **_k):
        raise exc

    monkeypatch.setattr(gh, "call", boom)
    with pytest.raises(CK.ArchivalLookupError, match=type(exc).__name__):
        CK._archival_merged_at("b")


def test_control_a_lookup_bug_outside_the_contract_still_raises_as_itself(monkeypatch):
    gh = wlfix.import_wl("wl_gh")

    def boom(*_a, **_k):
        raise KeyError("a programming error")

    monkeypatch.setattr(gh, "call", boom)
    with pytest.raises(KeyError):
        CK._archival_merged_at("b")


# ---- the wiring ---------------------------------------------------------------------------------


def test_the_stop_hook_queues_the_advisory_under_its_own_key_and_the_table_advises_only():
    body = inspect.getsource(CK._stop_sched_fresh)
    assert '"archival-due-soon"' in body
    assert "archival_due_soon_cached(" in body
    assert EFFORT.advises("archival-due-soon", "on") is True
    assert EFFORT.advises("archival-due-soon", "off") is False
    # An advisory, never a violation: it is queued with outq_add, not vadd, whatever the call's layout (review 6694bec7.2).
    keyed = [
        node.func.id
        for node in ast.walk(ast.parse(textwrap.dedent(body)))
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and any(isinstance(a, ast.Constant) and a.value == "archival-due-soon" for a in node.args)
    ]
    assert "vadd" not in keyed, "the advisory key is a vadd argument: %s" % keyed
    assert "outq_add" in keyed


def test_the_stop_segment_queues_the_advisory_through_outq_add_and_never_vadd(monkeypatch):
    """Review 6694bec7.2: the segment is RUN, so a one-line vadd call cannot hide from a source-text search."""
    queued = []
    violations = []
    monkeypatch.setattr(CK, "archival_due_soon_cached", lambda *_a, **_k: "ARCHIVAL DUE SOON: 1 x")
    monkeypatch.setattr(CK.wl_schedred, "refresh_freshness", lambda *_a, **_k: None)
    monkeypatch.setattr(CK.wl_schedred, "freshness_advisory", lambda *_a, **_k: "")
    monkeypatch.setattr(
        CK, "outq_add", lambda _wl, _sid, _doc, key, _text, prio, **_kw: queued.append((key, prio))
    )
    ns: dict[str, Any] = {
        "me8": "me",
        "root": "r",
        "session_id": "s",
        "state_doc": {},
        "worklist": None,
        "vadd": lambda *a, **_k: violations.append(a),
    }
    CK._stop_sched_fresh(ns)
    assert ("archival-due-soon", 2) in queued
    assert violations == []
    # Control: with no advisory text nothing is queued under the key.
    queued.clear()
    monkeypatch.setattr(CK, "archival_due_soon_cached", lambda *_a, **_k: "")
    CK._stop_sched_fresh(dict(ns))
    assert all(key != "archival-due-soon" for key, _prio in queued)


def test_a_checkout_with_no_review_directories_needs_no_retention_config(tmp_path):
    """Nothing tracked under agent/reviews/ means nothing to warn about, so the advisory never reads `.ci/config/commit-review.json` (a fixture world, or a checkout without one, must not raise a reader failure)."""
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    assert CK.archival_due_soon_text(str(tmp_path), NOW) == ""
