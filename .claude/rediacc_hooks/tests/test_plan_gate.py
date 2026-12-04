"""The plan gate's shared module (`rediacc_hooks.plan_gate`, box L2 of agent/plans/PLAN-plan-per-pr-loop.md) and the PR-body refresh that writes its `Plan:` line.

The two guards that call `plan_merge_refusal` have their own suites beside them (`guards/test-block_admin_merge.py`, `guards/test-block_push_to_protected_branch.py`); this file pins the module's parsing and the one writer of the link, `.claude/hooks/post-bash/refresh_pr_body.py`, driven through the same stubbed `git`/`gh` world `test_post_bash_differential.py` builds.
"""

import importlib
import json
import os
import pathlib
import re
import subprocess
import sys
import threading
import time
import typing

import pytest

from rediacc_hooks import plan_gate, syspath
from rediacc_hooks.tests import test_post_bash_differential as pbd
from rediacc_hooks.wellknown import GH_REPO

OPEN = "# PLAN-a\nStatus: approved\n\n## Boxes\n- [x] A the first box is ticked here\n- [ ] B the second box is still open here\n"
DONE = "# PLAN-b\nStatus: approved\n\n## Boxes\n- [x] A the first box is ticked here\n- [x] B the second box is ticked here\n"
NOBOX = "# PLAN-c\nStatus: approved\n\nProse only.\n"
STUB = "# PLAN: b (moved)\nStatus: moved\nMoved-To: agent/plans/_done/PLAN-b.md\n\nMoved.\n"

QUEUE = """# Plan queue

Prose naming agent/plans/PLAN-prose.md is not an entry.

1. agent/plans/PLAN-outside.md -- a numbered line outside both sections is not read

## Promoted

1. agent/plans/PLAN-missing.md
2. `agent/plans/PLAN-a.md` -- the live branch's plan

## Generated

<!-- queue:generated:begin -->
1. agent/plans/PLAN-b.md -- P2, approved
2. agent/plans/PLAN-a.md -- P2, approved
<!-- queue:generated:end -->
"""


_REAL_MERGED = plan_gate.merged_plan_prs


@pytest.fixture(autouse=True)
def _no_merged_prs(monkeypatch):
    """No case reaches GitHub: the merged-PR list is empty unless a case plants one (B8)."""
    monkeypatch.setattr(plan_gate, "merged_plan_prs", lambda _root: ([], ""))


@pytest.fixture
def root(tmp_path):
    plans = tmp_path / "agent" / "plans"
    (plans / "_done").mkdir(parents=True)
    (plans / "PLAN-a.md").write_text(OPEN, encoding="utf-8")
    (plans / "PLAN-b.md").write_text(DONE, encoding="utf-8")
    (plans / "PLAN-c.md").write_text(NOBOX, encoding="utf-8")
    (plans / "PLAN-moved.md").write_text(STUB, encoding="utf-8")
    (plans / "_done" / "PLAN-b.md").write_text(DONE, encoding="utf-8")
    (plans / "QUEUE.md").write_text(QUEUE, encoding="utf-8")
    return str(tmp_path)


def test_queue_reads_promoted_then_generated(root):
    assert plan_gate.queue(root) == [
        "agent/plans/PLAN-missing.md",
        "agent/plans/PLAN-a.md",
        "agent/plans/PLAN-b.md",
    ]


def test_queue_head_prefers_promoted_over_generated(tmp_path):
    plans = tmp_path / "agent" / "plans"
    plans.mkdir(parents=True)
    for name in ("PLAN-a.md", "PLAN-b.md"):
        (plans / name).write_text(OPEN, encoding="utf-8")
    gen = "## Generated\n\n<!-- queue:generated:begin -->\n1. agent/plans/PLAN-a.md\n<!-- queue:generated:end -->\n"
    (plans / "QUEUE.md").write_text(gen, encoding="utf-8")
    assert plan_gate.queue_head(str(tmp_path)) == "agent/plans/PLAN-a.md"
    # Promoted wins by section, not by position in the file.
    (plans / "QUEUE.md").write_text(
        gen + "\n## Promoted\n\n1. agent/plans/PLAN-b.md\n", encoding="utf-8"
    )
    assert plan_gate.queue_head(str(tmp_path)) == "agent/plans/PLAN-b.md"


def test_queue_head_skips_a_plan_that_does_not_exist(root):
    assert plan_gate.queue_head(root) == "agent/plans/PLAN-a.md"


def test_no_queue_file_is_an_empty_queue(tmp_path):
    assert plan_gate.queue(str(tmp_path)) == []
    assert plan_gate.queue_head(str(tmp_path)) == ""


def test_the_seeded_queue_names_existing_plans():
    """The committed queue is read by the same parser, and every entry exists: a renamed plan breaks the link."""
    repo = pathlib.Path(__file__).resolve().parents[3]
    entries = plan_gate.queue(str(repo))
    assert entries, "agent/plans/QUEUE.md holds no entry the parser reads"
    missing = [e for e in entries if not (repo / e).is_file()]
    assert not missing, missing


@pytest.mark.parametrize(
    ("body", "want"),
    [
        ("Plan: agent/plans/PLAN-a.md", "open box"),
        ("Plan: agent/plans/PLAN-a.md\nOperational-Reason: M7 runs after merge", "open box"),
        ("Operational-Reason: GitHub cannot rebase this PR", ""),
        ("Plan: agent/plans/PLAN-b.md", ""),
        ("- **Plan:** `agent/plans/PLAN-b.md`", ""),
        ("Plan: agent/plans/PLAN-moved.md", ""),
        ("Prose only.", "names no plan"),
        ("", "names no plan"),
        (None, "could not be read"),
        ("Plan: agent/plans/PLAN-b.md, agent/plans/PLAN-a.md", "names 2 plans"),
        ("Plan: agent/plans/PLAN-b.md\nPlan: agent/plans/PLAN-a.md", "names 2 plans"),
        ("Plan: agent/plans/PLAN-c.md", "no boxes"),
        ("Plan: agent/plans/PLAN-zz.md", "does not exist"),
        ("Plan: ../../etc/PLAN-x.md", "not agent/plans/PLAN-<slug>.md"),
        ("Plan: the merges one", "not agent/plans/PLAN-<slug>.md"),
        (
            "Plan: agent/plans/PLAN-a.md\n<!-- pushed-head:begin -->\nOperational-Reason: x\n<!-- pushed-head:end -->",
            "open box",
        ),
        (
            "<!-- worklist-epics:begin -->\nPlan: agent/plans/PLAN-b.md\n<!-- worklist-epics:end -->",
            "names no plan",
        ),
    ],
)
def test_plan_merge_refusal(root, body, want):
    got = plan_gate.plan_merge_refusal(root, body, merged=[])
    if want:
        assert want in got, got
    else:
        assert got == "", got


def test_with_plan_line_is_set_once():
    once = plan_gate.with_plan_line("Body text.", "agent/plans/PLAN-a.md")
    assert once == "Plan: agent/plans/PLAN-a.md\n\nBody text."
    assert plan_gate.with_plan_line(once, "agent/plans/PLAN-b.md") == once
    assert plan_gate.with_plan_line("Body text.", "") == "Body text."


# ---- the writer: refresh_pr_body ------------------------------------------------------------


def _patch_table(body, repo=GH_REPO):
    return dict(
        pbd._git(),
        **{
            pbd._default("gh"): {"rc": 0},
            pbd.REPO_VIEW: {"out": repo + "\n"},
            pbd._pr_list(repo=repo): {"out": "543\n"},
            pbd._key("gh", "pr", "view", "543", "--json", "body", "--jq", ".body"): {
                "out": body + "\n"
            },
            pbd._key(
                "gh", "api", "repos/%s/pulls/543" % repo, "-X", "PATCH", "-F", "body=@<TMP>"
            ): {"out": '{"ok":true}\n'},
        },
    )


PROMOTED_A = "## Promoted\n\n1. agent/plans/PLAN-a.md\n"


def _tip_table(table, queue=PROMOTED_A, present=("agent/plans/PLAN-a.md",), readable=True):
    """`table` plus what the stubbed git answers about the PUSHED TIP: `ls-remote` names pbd.TIP (or fails when not `readable`), `show <tip>:QUEUE.md` is `queue`, and `cat-file -e <tip>:<rel>` succeeds only for `present` (the stub's default rc is 0, so every absent plan is stated as rc 1)."""
    out = dict(table)
    ls = pbd._key("git", "ls-remote", "origin", "refs/heads/" + pbd.BRANCH)
    out[ls] = {"out": "%s\trefs/heads/%s\n" % (pbd.TIP, pbd.BRANCH)} if readable else {"rc": 128}
    out[pbd._key("git", "show", "%s:%s" % (pbd.TIP, plan_gate.QUEUE_REL))] = {"out": queue}
    for rel in ("agent/plans/PLAN-a.md", "agent/plans/PLAN-b.md", "agent/plans/PLAN-c.md"):
        key = pbd._key("git", "cat-file", "-e", "%s:%s" % (pbd.TIP, rel))
        out[key] = {"rc": 0} if rel in present else {"rc": 128}
    return out


def _refresh(tmp_path, table, with_queue=True):
    env, work = pbd._world(tmp_path, table)
    if with_queue:
        plans = work / "repo" / "agent" / "plans"
        plans.mkdir(parents=True)
        (plans / "PLAN-a.md").write_text(OPEN, encoding="utf-8")
        (plans / "QUEUE.md").write_text(PROMOTED_A, encoding="utf-8")
    proc = subprocess.run(
        ["python3", str(pbd.SUBJECTS["refresh-pr-body"])],
        input=json.dumps({"tool_input": {"command": "git push"}}).encode(),
        capture_output=True,
        check=False,
        env=env,
        cwd=str(work),
        timeout=120,
    )
    assert proc.returncode == 0, proc.stderr
    record = work / "record.txt"
    return record.read_text(encoding="utf-8") if record.is_file() else None


def test_refresh_writes_the_queue_head_as_the_plan_line(tmp_path):
    body = _refresh(tmp_path, _tip_table(_patch_table("A body with no plan.")))
    assert body is not None
    assert body.startswith("Plan: agent/plans/PLAN-a.md\n\nA body with no plan."), body


def test_refresh_ignores_a_plan_only_the_working_tree_carries(tmp_path):
    """The plan is queued and on disk but absent at the pushed tip: CI would judge a body naming a file the head lacks."""
    table = _tip_table(_patch_table("A body with no plan."), present=())
    body = _refresh(tmp_path, table)
    assert body is not None
    assert "Plan:" not in body, body


def test_refresh_ignores_a_queue_only_the_working_tree_carries(tmp_path):
    """The tip's QUEUE.md does not list the plan the working tree's queue promotes."""
    table = _tip_table(_patch_table("A body with no plan."), queue="## Promoted\n")
    body = _refresh(tmp_path, table)
    assert body is not None
    assert "Plan:" not in body, body


def test_refresh_reads_the_queue_at_the_tip_not_the_working_tree(tmp_path):
    """The tip promotes PLAN-b (present there); the working tree promotes PLAN-a: the tip wins."""
    tip_queue = "## Promoted\n\n1. agent/plans/PLAN-b.md\n"
    table = _tip_table(
        _patch_table("A body with no plan."), queue=tip_queue, present=("agent/plans/PLAN-b.md",)
    )
    body = _refresh(tmp_path, table)
    assert body is not None
    assert body.startswith("Plan: agent/plans/PLAN-b.md\n\n"), body


def test_refresh_with_an_unreadable_tip_writes_no_plan_line(tmp_path):
    table = _tip_table(_patch_table("A body with no plan."), readable=False)
    body = _refresh(tmp_path, table)
    assert body is not None
    assert "Plan:" not in body, body
    assert "Last pushed" in body


def test_refresh_keeps_a_plan_line_the_body_already_has(tmp_path):
    body = _refresh(tmp_path, _tip_table(_patch_table("Plan: agent/plans/PLAN-b.md\n\nWork.")))
    assert body is not None
    assert body.startswith("Plan: agent/plans/PLAN-b.md\n\nWork."), body
    assert "PLAN-a" not in body


def test_refresh_without_a_queue_adds_no_plan_line(tmp_path):
    body = _refresh(tmp_path, _patch_table("Plain."), with_queue=False)
    assert body is not None
    assert "Plan:" not in body, body


def test_refresh_leaves_a_foreign_repo_unlinked(tmp_path):
    body = _refresh(tmp_path, _patch_table("Plain.", repo="someone/other"))
    assert body is not None
    assert "Plan:" not in body, body


# ---------------------------------------------------------------- the generated half (`wl_planqueue`, worklist #0f45b81d)


def _pq():

    syspath.on_sys_path(plan_gate.STOP_DIR)
    return importlib.import_module("wl_planqueue")


def _plan(status, priority="P2", extra=""):
    return (
        "# PLAN\nStatus: %s\nPriority: %s -- seed\n%s\n## Boxes\n- [ ] A one open box sits here\n"
        % (status, priority, extra)
    )


PROMOTED = "# Plan queue\n\nHand prose, kept   as typed.\n\n## Promoted\n\n1. agent/plans/PLAN-picked.md -- the operator's pick\n\n"


@pytest.fixture
def qroot(tmp_path):
    """A git checkout: PLAN-untracked.md is left out of the index, every other plan is added."""
    plans = tmp_path / "agent" / "plans"
    (plans / "_done").mkdir(parents=True)
    files = {
        "PLAN-picked.md": _plan("approved", "P0"),
        "PLAN-held-urgent.md": _plan("held", "P0"),
        "PLAN-open-late.md": _plan("ready", "P3"),
        "PLAN-open-early.md": _plan("approved", "P1"),
        "PLAN-finished.md": _plan("done", "P0"),
        "PLAN-untracked.md": _plan("approved", "P0"),
        "_done/PLAN-old.md": _plan("done", "P0"),
    }
    for rel, text in files.items():
        (plans / rel).write_text(text, encoding="utf-8")
    (plans / "QUEUE.md").write_text(PROMOTED, encoding="utf-8")
    env = {"PATH": "/usr/bin:/bin", "HOME": str(tmp_path), "GIT_CONFIG_NOSYSTEM": "1"}
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True, env=env)
    tracked = [str(plans / r) for r in files if r != "PLAN-untracked.md"]
    subprocess.run(["git", "-C", str(tmp_path), "add", "--", *tracked], check=True, env=env)
    return tmp_path


def _generated(root):
    pq = _pq()
    return pq.entries((root / pq.QUEUE_REL).read_text(encoding="utf-8"))[1]


def test_regenerate_preserves_promoted_byte_for_byte(qroot):
    pq = _pq()
    assert pq.problems(qroot), "a queue with no generated section must be reported"
    assert pq.refresh(qroot) is True
    text = (qroot / pq.QUEUE_REL).read_text(encoding="utf-8")
    # The hand-written bytes survive; the one addition under `## Promoted` is the generated progress block.
    assert pq.without_progress(text).startswith(PROMOTED), text
    assert pq.progress_text(text) is not None
    assert pq.refresh(qroot) is False
    # A hand edit to Promoted survives the next regenerate untouched.
    edited = text.replace("the operator's pick", "re-noted by hand")
    (qroot / pq.QUEUE_REL).write_text(edited, encoding="utf-8")
    pq.refresh(qroot)
    assert (qroot / pq.QUEUE_REL).read_text(encoding="utf-8") == edited


def test_generated_order_by_priority_without_promoted_finished_or_untracked(qroot):
    """Every fixture plan is not started, so Priority decides among the unheld ones, and a held plan follows them (#93798daa, PLAN-stop-hook-one-plan-scope Design 6)."""
    _pq().refresh(qroot)
    assert _generated(qroot) == [
        "agent/plans/PLAN-open-early.md",
        "agent/plans/PLAN-open-late.md",
        "agent/plans/PLAN-held-urgent.md",
    ]


def test_generated_lines_carry_priority_and_status(qroot):
    pq = _pq()
    pq.refresh(qroot)
    text = (qroot / pq.QUEUE_REL).read_text(encoding="utf-8")
    assert "1. agent/plans/PLAN-open-early.md -- P1, approved, not started\n" in text
    assert "3. agent/plans/PLAN-held-urgent.md -- P0, held, not started\n" in text


def test_stale_generated_section_is_refused_by_the_freshness_check(qroot):
    pq = _pq()
    pq.refresh(qroot)
    assert pq.problems(qroot) == []
    path = qroot / pq.QUEUE_REL
    fresh = path.read_text(encoding="utf-8")
    stale = fresh.replace("PLAN-open-late.md -- P3, ready", "PLAN-open-late.md -- P3, held")
    assert stale != fresh
    path.write_text(stale, encoding="utf-8")
    assert pq.problems(qroot), "a hand-edited generated section must be refused"
    assert pq.problems(qroot, update=True) == []
    assert path.read_text(encoding="utf-8") == fresh


def test_the_committed_queue_is_fresh_and_its_head_is_the_first_promoted_plan():
    """The head is whatever the operator promoted first, never a pinned name: `## Promoted` is hand-ordered, so a test naming one plan went red the day PLAN-github-pr-review-restore was promoted ahead of the loop plan (2026-10-03)."""
    repo = pathlib.Path(__file__).resolve().parents[3]
    pq = _pq()
    text = (repo / pq.QUEUE_REL).read_text(encoding="utf-8")
    promoted = text.split("\n## Promoted\n", 1)[1].split("\n## Generated\n", 1)[0]
    first = re.search(r"^1\. (agent/plans/\S+\.md)", promoted, re.MULTILINE)
    head = pq.entries(text)[0][0]
    assert first
    assert head == first.group(1)
    assert (repo / head).is_file(), head
    assert pq.problems(repo) == [], "run `npm run check:ci-plan-record -- --update`"


def test_refresh_index_also_refreshes_the_queue(qroot):
    """The `--plan-tick` path: `wl_planrec.refresh_index` leaves the queue fresh, so a tick that changes a plan's rank cannot leave check:ci-plan-record red."""
    pq = _pq()
    wl_checks = importlib.import_module("wl_checks")
    wl_planrec = importlib.import_module("wl_planrec")

    assert pq.problems(qroot)
    wl_planrec.refresh_index(str(qroot), wl_checks.plan_records, wl_checks.plan_box_census)
    assert pq.problems(qroot) == []
    after = (qroot / pq.QUEUE_REL).read_text(encoding="utf-8")
    assert pq.without_progress(after).startswith(PROMOTED)
    assert pq.progress_text(after) is not None


# ---------------------------------------------------------------- the progress order (operator rulings 2026-10-02)


def _box_plan(status="approved", priority="P2", opened=1, done=0, depends=""):
    """A plan with `done` ticked and `opened` open boxes. `depends` is a Depends-On value; "" declares no-dep."""
    dep = depends or "no-dep -- a standalone plan in the queue fixture"
    boxes = "".join("- [x] D%d a ticked box sits here\n" % i for i in range(done))
    boxes += "".join("- [ ] O%d an open box sits here\n" % i for i in range(opened))
    return "# PLAN\nStatus: %s\nDepends-On: %s\nPriority: %s -- seed\n\n## Boxes\n%s" % (
        status,
        dep,
        priority,
        boxes,
    )


def _queue_root(tmp_path, plans: dict[str, str]):
    """A git checkout holding `plans` (every one tracked) and a queue with an empty Promoted list, regenerated once."""
    folder = tmp_path / "agent" / "plans"
    folder.mkdir(parents=True)
    for name, text in plans.items():
        (folder / name).write_text(text, encoding="utf-8")
    (folder / "QUEUE.md").write_text("# Plan queue\n\n## Promoted\n\n", encoding="utf-8")
    env = {"PATH": "/usr/bin:/bin", "HOME": str(tmp_path), "GIT_CONFIG_NOSYSTEM": "1"}
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True, env=env)
    subprocess.run(
        ["git", "-C", str(tmp_path), "add", "--", *(str(folder / n) for n in plans)],
        check=True,
        env=env,
    )
    _pq().refresh(tmp_path)
    return tmp_path


def _names(root):
    return [rel.rsplit("/", 1)[-1] for rel in _generated(root)]


def _not_queued(root):
    """The text after `### Not queued` inside the generated block, "" when there is none."""
    pq = _pq()
    block = pq.generated_text((root / pq.QUEUE_REL).read_text(encoding="utf-8"))
    assert block is not None
    _head, sep, tail = block.partition("### Not queued\n")
    return tail if sep else ""


def test_in_progress_precedes_not_started_regardless_of_priority(tmp_path):
    root = _queue_root(
        tmp_path,
        {
            "PLAN-urgent-fresh.md": _box_plan(priority="P0 (operator)"),
            "PLAN-late-started.md": _box_plan(priority="P3", opened=2, done=1),
        },
    )
    assert _names(root) == ["PLAN-late-started.md", "PLAN-urgent-fresh.md"]


def test_held_follows_unheld_and_is_kept_in_the_note(tmp_path):
    root = _queue_root(
        tmp_path,
        {
            "PLAN-held.md": _box_plan(status="held", priority="P0"),
            "PLAN-open.md": _box_plan(priority="P1"),
        },
    )
    assert _names(root) == ["PLAN-open.md", "PLAN-held.md"]
    text = (root / _pq().QUEUE_REL).read_text(encoding="utf-8")
    assert "2. agent/plans/PLAN-held.md -- P0, held, not started\n" in text, text


def test_a_plan_with_no_open_box_is_not_queued_and_is_named(tmp_path):
    root = _queue_root(
        tmp_path,
        {
            "PLAN-all-ticked.md": _box_plan(opened=0, done=2),
            "PLAN-no-boxes.md": _box_plan(opened=0, done=0),
            "PLAN-work.md": _box_plan(),
        },
    )
    assert _names(root) == ["PLAN-work.md"]
    note = _not_queued(root)
    assert "- agent/plans/PLAN-all-ticked.md -- all boxes ticked: close it\n" in note, note
    assert "- agent/plans/PLAN-no-boxes.md -- no boxes yet: add boxes\n" in note, note
    queued = plan_gate.queue(str(root))
    assert queued == ["agent/plans/PLAN-work.md"], queued


@pytest.mark.parametrize(
    ("plans", "before"),
    [
        pytest.param(
            {
                "PLAN-dep.md": _box_plan(priority="P0", depends="PLAN-pre.md"),
                "PLAN-pre.md": _box_plan(status="held", priority="P3"),
            },
            [("PLAN-pre.md", "PLAN-dep.md")],
            id="direct",
        ),
        pytest.param(
            {
                "PLAN-top.md": _box_plan(priority="P0", opened=1, done=1, depends="PLAN-mid.md"),
                "PLAN-mid.md": _box_plan(priority="P1", depends="PLAN-low.md"),
                "PLAN-low.md": _box_plan(status="held", priority="P3"),
            },
            [("PLAN-low.md", "PLAN-mid.md"), ("PLAN-mid.md", "PLAN-top.md")],
            id="transitive",
        ),
        pytest.param(
            {
                "PLAN-dep.md": _box_plan(priority="P0", depends="PLAN-pre.md#T3"),
                "PLAN-pre.md": _box_plan(status="held", priority="P3"),
            },
            [("PLAN-pre.md", "PLAN-dep.md")],
            id="task-ref",
        ),
        pytest.param(
            {
                "PLAN-parent.md": _box_plan(priority="P0", opened=1, done=1),
                "PLAN-parent.S1.md": _box_plan(status="held", priority="P3"),
            },
            [("PLAN-parent.S1.md", "PLAN-parent.md")],
            id="sub-plan",
        ),
    ],
)
def test_a_dependent_never_precedes_its_prerequisite(tmp_path, plans, before):
    names = _names(_queue_root(tmp_path, plans))
    assert sorted(names) == sorted(plans), names
    for first, then in before:
        assert names.index(first) < names.index(then), names


def test_a_prerequisite_of_an_in_progress_plan_is_pulled_ahead(tmp_path):
    root = _queue_root(
        tmp_path,
        {
            "PLAN-started.md": _box_plan(priority="P3", opened=1, done=1, depends="PLAN-needed.md"),
            "PLAN-needed.md": _box_plan(priority="P3"),
            "PLAN-unrelated.md": _box_plan(priority="P0"),
        },
    )
    assert _names(root) == ["PLAN-needed.md", "PLAN-started.md", "PLAN-unrelated.md"]


def test_a_dependency_cycle_is_broken_and_reported(tmp_path):
    root = _queue_root(
        tmp_path,
        {
            "PLAN-a.md": _box_plan(depends="PLAN-b.md"),
            "PLAN-b.md": _box_plan(depends="PLAN-a.md"),
            "PLAN-c.md": _box_plan(priority="P3"),
        },
    )
    assert _names(root) == ["PLAN-a.md", "PLAN-b.md", "PLAN-c.md"]
    note = _not_queued(root)
    assert "dependency cycle PLAN-a.md -> PLAN-b.md -> PLAN-a.md" in note, note
    assert _pq().problems(root) == []


# ---------------------------------------------------------------- the PR's plan set (operator ruling 7 of PLAN-stop-hook-one-plan-scope, 2026-10-03)


def _dep_root(tmp_path, plans: dict[str, str], queue: str = ""):
    """A plan tree holding `plans` (basename -> text) and, when given, a QUEUE.md whose Promoted list names `queue`."""
    folder = tmp_path / "agent" / "plans"
    folder.mkdir(parents=True)
    for name, text in plans.items():
        (folder / name).write_text(text, encoding="utf-8")
    if queue:
        (folder / "QUEUE.md").write_text(
            "# Plan queue\n\n## Promoted\n\n1. agent/plans/%s\n" % queue, encoding="utf-8"
        )
    return str(tmp_path)


def _rel(name):
    return "agent/plans/%s" % name


def test_pr_plan_set_without_depends_equals_the_named_plan(root):
    """Control: no `Depends-On:` anywhere, so the set is exactly the body's plan, or the queue head with no body."""
    assert plan_gate.pr_plan_set(root, "Plan: agent/plans/PLAN-a.md") == ((_rel("PLAN-a.md"),), [])
    assert plan_gate.pr_plan_set(root, None) == ((_rel("PLAN-a.md"),), [])
    assert plan_gate.pr_plan_set(root, "Prose only.") == ((_rel("PLAN-a.md"),), [])


def test_pr_plan_set_operational_reason_keeps_every_named_plan(root):
    body = "Plan: agent/plans/PLAN-a.md, agent/plans/PLAN-b.md\nOperational-Reason: one PR"
    plans, problems = plan_gate.pr_plan_set(root, body)
    assert plans == (_rel("PLAN-a.md"), _rel("PLAN-b.md"))
    assert problems == []


def test_an_open_prerequisite_joins_the_set_first_and_refuses_the_merge(tmp_path):
    root = _dep_root(
        tmp_path,
        {
            "PLAN-a.md": _box_plan(opened=0, done=2, depends="PLAN-p.md"),
            "PLAN-p.md": _box_plan(opened=1, done=1),
        },
    )
    body = "Plan: agent/plans/PLAN-a.md"
    assert plan_gate.pr_plan_set(root, body) == ((_rel("PLAN-p.md"), _rel("PLAN-a.md")), [])
    got = plan_gate.plan_merge_refusal(root, body)
    assert "PLAN-p.md" in got, got
    assert "prerequisite" in got, got


@pytest.mark.parametrize(
    "prereq",
    [_box_plan(opened=0, done=2), _box_plan(status="done", opened=1, done=1)],
    ids=["every-box-ticked", "finished-status"],
)
def test_a_finished_prerequisite_is_not_in_the_set(tmp_path, prereq):
    """Control: the same edge with the prerequisite finished, by its boxes or its Status."""
    root = _dep_root(
        tmp_path,
        {"PLAN-a.md": _box_plan(opened=0, done=2, depends="PLAN-p.md"), "PLAN-p.md": prereq},
    )
    body = "Plan: agent/plans/PLAN-a.md"
    assert plan_gate.pr_plan_set(root, body) == ((_rel("PLAN-a.md"),), [])
    assert plan_gate.plan_merge_refusal(root, body) == ""


def test_a_transitive_chain_orders_the_deepest_prerequisite_first(tmp_path):
    root = _dep_root(
        tmp_path,
        {
            "PLAN-a.md": _box_plan(depends="PLAN-b.md"),
            "PLAN-b.md": _box_plan(depends="PLAN-c.md"),
            "PLAN-c.md": _box_plan(),
        },
        queue="PLAN-a.md",
    )
    want = (_rel("PLAN-c.md"), _rel("PLAN-b.md"), _rel("PLAN-a.md"))
    assert plan_gate.pr_plan_set(root, "Plan: agent/plans/PLAN-a.md") == (want, [])
    # With no body the queue head is the PR's plan, closed the same way.
    assert plan_gate.pr_plan_set(root, None) == (want, [])


def test_a_held_prerequisite_stays_in_the_set(tmp_path):
    root = _dep_root(
        tmp_path,
        {"PLAN-a.md": _box_plan(depends="PLAN-h.md"), "PLAN-h.md": _box_plan(status="held")},
    )
    plans, problems = plan_gate.pr_plan_set(root, "Plan: agent/plans/PLAN-a.md")
    assert plans == (_rel("PLAN-h.md"), _rel("PLAN-a.md"))
    assert problems == []


def test_a_cycle_is_a_named_problem_and_fails_the_merge_closed(tmp_path):
    root = _dep_root(
        tmp_path,
        {
            "PLAN-a.md": _box_plan(opened=0, done=1, depends="PLAN-b.md"),
            "PLAN-b.md": _box_plan(depends="PLAN-a.md"),
        },
    )
    body = "Plan: agent/plans/PLAN-a.md"
    plans, problems = plan_gate.pr_plan_set(root, body)
    assert set(plans) == {_rel("PLAN-a.md"), _rel("PLAN-b.md")}
    assert any(
        "cycle" in p and _rel("PLAN-a.md") in p and _rel("PLAN-b.md") in p for p in problems
    ), problems
    assert "cycle" in plan_gate.plan_merge_refusal(root, body)


def test_an_unresolvable_dependency_is_a_problem_naming_its_path(tmp_path):
    root = _dep_root(tmp_path, {"PLAN-a.md": _box_plan(opened=0, done=1, depends="PLAN-zz.md")})
    body = "Plan: agent/plans/PLAN-a.md"
    plans, problems = plan_gate.pr_plan_set(root, body)
    assert plans == (_rel("PLAN-a.md"),)
    assert any("PLAN-zz.md" in p and _rel("PLAN-a.md") in p for p in problems), problems
    assert "PLAN-zz.md" in plan_gate.plan_merge_refusal(root, body)


# ---------------------------------------------------------------- the plan fixtures (shared with test_plan_gate_ceiling and test_wl_boxready)

SETTINGS = "```stop-hook\neffort: high\n```\n"


def _xplan(opened=1, done=0, depends="", status="approved", conc="parallel", owns=""):
    """A plan carrying the X fields `wl_planconc.spawn_verdict` reads; `owns` defaults to a folder of its own."""
    dep = depends or "no-dep -- a standalone plan in the plan fixture"
    boxes = "".join("- [x] D%d a ticked box sits here\n" % i for i in range(done))
    boxes += "".join("- [ ] O%d an open box sits here\n" % i for i in range(opened))
    return (
        "# PLAN\nStatus: %s\nOwner: d778be9d\nDepends-On: %s\nPriority: P2 -- seed\nConcurrency: %s\nOwns: %s\n\n## Boxes\n%s"
        % (status, dep, conc, owns or "docs/{name}/**", boxes)
    )


def _plan_root(tmp_path, plans: dict[str, str], promoted: list[str], settings: str = SETTINGS):
    """A plan tree with `plans` (name -> text, `{name}` in Owns replaced), a QUEUE.md whose Settings block is `settings` and whose Promoted list is `promoted` (entries may carry ` -- solo`)."""
    folder = tmp_path / "agent" / "plans"
    folder.mkdir(parents=True)
    for name, text in plans.items():
        (folder / ("PLAN-%s.md" % name)).write_text(text.replace("{name}", name), encoding="utf-8")
    lines = "".join(
        "%d. agent/plans/PLAN-%s.md%s\n" % (i + 1, e.split(" -- ")[0], e[len(e.split(" -- ")[0]) :])
        for i, e in enumerate(promoted)
    )
    (folder / "QUEUE.md").write_text(
        "# Plan queue\n\n## Settings\n\n%s\n## Promoted\n\n%s" % (settings, lines), encoding="utf-8"
    )
    return str(tmp_path)


def _t(name):
    return "agent/plans/PLAN-%s.md" % name


def test_settings_at_reads_the_working_tree_and_defaults_without_a_file(tmp_path):
    root = _plan_root(tmp_path, {"a": _xplan()}, ["a"], "```stop-hook\neffort: quiet\n```\n")
    got, problems = plan_gate.settings_at(root)
    assert got.effort == "quiet"
    assert problems == []
    empty, problems = plan_gate.settings_at(str(tmp_path / "nowhere"))
    assert empty.effort == plan_gate._planqueue().Settings().effort
    assert problems == []


def test_settings_at_a_non_utf8_queue_falls_back_to_defaults(tmp_path):
    """A QUEUE.md that is not valid UTF-8 falls back to defaults and is reported as a problem; it once raised UnicodeDecodeError through every caller, and then read as silently absent."""
    (tmp_path / "agent" / "plans").mkdir(parents=True)
    (tmp_path / "agent" / "plans" / "QUEUE.md").write_bytes(
        b"## Settings\n\xff\xfe effort: quiet\n"
    )
    got, problems = plan_gate.settings_at(str(tmp_path))
    assert got.effort == plan_gate._planqueue().Settings().effort
    assert any("unreadable" in p for p in problems), problems


TWO = "Plan: agent/plans/PLAN-a.md, agent/plans/PLAN-b.md"


def test_a_multi_plan_body_is_refused_with_every_plan_ticked(tmp_path):
    """A plan rides exactly one PR and a PR carries one plan (agent/plans/PLAN-simple-two-tree-loop.md ruling 4), so two ticked plans on one `Plan:` line are refused whatever QUEUE.md says. The control: the same ticked plan alone merges."""
    root = _plan_root(
        tmp_path, {"a": _xplan(opened=0, done=2), "b": _xplan(opened=0, done=1)}, ["a"]
    )
    assert "names 2 plans" in plan_gate.plan_merge_refusal(root, TWO, merged=[])
    assert plan_gate.plan_merge_refusal(root, "Plan: %s" % _t("a"), merged=[]) == ""


def test_an_operational_reason_admits_no_open_box_on_any_named_plan(tmp_path):
    """B8 (Open question 1): `Operational-Reason:` keeps only its fast-forward fallback role; every box of every named plan must be ticked. The control: both plans ticked merge."""
    root = _plan_root(tmp_path, {"a": _xplan(opened=0, done=2), "b": _xplan(opened=1)}, ["a"])
    got = plan_gate.plan_merge_refusal(root, TWO + "\nOperational-Reason: one PR", merged=[])
    assert "open box" in got, got
    assert "PLAN-b" in got, got
    done = _plan_root(
        tmp_path / "done", {"a": _xplan(opened=0, done=2), "b": _xplan(opened=0, done=1)}, ["a"]
    )
    assert plan_gate.plan_merge_refusal(done, TWO + "\nOperational-Reason: one PR", merged=[]) == ""


def test_a_plan_an_earlier_merged_pr_named_is_refused(root):
    """B8: a plan rides exactly one PR. PLAN-b is fully ticked; a merged PR #601 already named it, so a second PR naming it is refused. The control: the same body with no such merged PR merges."""
    body = "Plan: agent/plans/PLAN-b.md"
    got = plan_gate.plan_merge_refusal(root, body, merged=[(601, ["agent/plans/PLAN-b.md"])])
    assert "already rode PR #601" in got, got
    assert plan_gate.plan_merge_refusal(root, body, merged=[(600, ["agent/plans/PLAN-a.md"])]) == ""
    assert plan_gate.plan_merge_refusal(root, body, merged=[]) == ""


def test_the_merged_prs_are_read_from_gh_and_an_unreadable_answer_refuses(root, monkeypatch):
    calls = []

    def fake(r):
        calls.append(r)
        return [(601, ["agent/plans/PLAN-b.md"])], ""

    monkeypatch.setattr(plan_gate, "merged_plan_prs", fake)
    assert "already rode PR #601" in plan_gate.plan_merge_refusal(
        root, "Plan: agent/plans/PLAN-b.md"
    )
    assert calls == [root], "with no list passed the gate reads gh itself"
    monkeypatch.setattr(plan_gate, "merged_plan_prs", lambda _r: (None, "gh: could not connect"))
    got = plan_gate.plan_merge_refusal(root, "Plan: agent/plans/PLAN-b.md")
    assert "could not be read" in got, got
    assert "could not connect" in got, got


def test_merged_plan_prs_parses_each_body_through_the_plan_line_reader(tmp_path, monkeypatch):
    answer = tmp_path / "merged.json"
    answer.write_text(
        json.dumps(
            [
                {"number": 601, "body": "Plan: agent/plans/PLAN-b.md\nmore"},
                {"number": 600, "body": "no plan"},
            ]
        ),
        encoding="utf-8",
    )
    stub = tmp_path / "bin" / "gh"
    stub.parent.mkdir()
    stub.write_text("#!/bin/sh\ncat '%s'\n" % answer, encoding="utf-8")
    stub.chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (stub.parent, os.environ.get("PATH", "")))
    got, err = _REAL_MERGED(str(tmp_path))
    assert err == "", err
    assert got == [(601, ["agent/plans/PLAN-b.md"]), (600, [])], got
    # Control: a gh that fails is an unreadable list, never an empty one.
    stub.write_text("#!/bin/sh\necho 'gh: down' >&2\nexit 1\n", encoding="utf-8")
    got, err = _REAL_MERGED(str(tmp_path))
    assert got is None, got
    assert "down" in err, err


def _main_thread_naps(monkeypatch) -> list[float]:
    """The naps this thread takes through `time.sleep`, recorded exactly: the patch is process-wide, so another thread's short naps are dropped at the source and the retry's pause sequence can be asserted whole.

    `subprocess` itself naps too: `Popen._wait` with a timeout polls with a doubling 0.001 s sleep while a slow child (a loaded host) has not exited, and those naps once filled the list. They are dropped by their caller's module (`subprocess`, the one measured), so every nap this thread's other callers take still counts: the code under test's own, and a test helper's or library's."""
    naps: list[float] = []
    main = threading.get_ident()

    def record(seconds):
        if (
            threading.get_ident() == main
            and sys._getframe(1).f_globals.get("__name__") != "subprocess"
        ):
            naps.append(seconds)

    monkeypatch.setattr(time, "sleep", record)
    return naps


def test_main_thread_naps_drops_subprocess_polling_and_keeps_other_callers(monkeypatch):
    """bfda44df.2: the recorder's `subprocess` filter has its own control. A real child that outlives the first poll leaves the list empty (if Python moved `Popen._wait`'s polling out of the `subprocess` module, the naps would refill and this fails for that reason), a nap from a frame named `subprocess` is dropped, and one from the test's own frame is kept."""
    naps = _main_thread_naps(monkeypatch)
    subprocess.run([sys.executable, "-c", "import time; time.sleep(0.3)"], timeout=30, check=True)
    assert naps == [], naps
    ns: dict[str, typing.Any] = {"__name__": "subprocess", "time": time}
    exec("def nap():\n    time.sleep(0.001)", ns)
    ns["nap"]()
    assert naps == []
    time.sleep(7)
    assert naps == [7], naps


def _counting_gh(tmp_path, first_failure: str):
    """A gh stub that counts its calls in `calls` and fails the first one with `first_failure` on stderr; later calls print an empty list. Returns the counter file."""
    calls = tmp_path / "calls"
    calls.write_text("", encoding="utf-8")
    stub = tmp_path / "bin" / "gh"
    stub.parent.mkdir()
    stub.write_text(
        "#!/bin/sh\necho x >> '%s'\n"
        "if [ \"$(wc -l < '%s')\" -le 1 ]; then echo '%s' >&2; exit 1; fi\n"
        "echo '[]'\n" % (calls, calls, first_failure),
        encoding="utf-8",
    )
    stub.chmod(0o755)
    return calls


def test_merged_plan_prs_retries_one_transient_failure_and_answers(tmp_path, monkeypatch):
    calls = _counting_gh(tmp_path, "HTTP 502: Bad Gateway")
    naps = _main_thread_naps(monkeypatch)
    monkeypatch.setenv("PATH", "%s:%s" % (tmp_path / "bin", os.environ.get("PATH", "")))
    got, err = _REAL_MERGED(str(tmp_path))
    assert (got, err) == ([], ""), (got, err)
    assert len(calls.read_text(encoding="utf-8").splitlines()) == 2, "one retry after the 502"
    assert naps == [2], naps


def test_merged_plan_prs_does_not_retry_a_client_error(tmp_path, monkeypatch):
    """Control for the retry above: a 4xx is final, so the call count stays at one and nothing sleeps."""
    calls = _counting_gh(tmp_path, "HTTP 404: Not Found")
    naps = _main_thread_naps(monkeypatch)
    monkeypatch.setenv("PATH", "%s:%s" % (tmp_path / "bin", os.environ.get("PATH", "")))
    got, err = _REAL_MERGED(str(tmp_path))
    assert got is None, got
    assert "404" in err, err
    assert len(calls.read_text(encoding="utf-8").splitlines()) == 1
    assert naps == [], naps


def test_the_fail_safe_settings_carry_no_batch_keys():
    """The stand-in for an unimportable wl_planqueue carries only the keys something still reads; the batch loop's keys went with it (agent/plans/PLAN-simple-two-tree-loop.md B4), and commit_remind_min left the settings for a constant in code (B5), as the writer limit later left the code entirely (agent/plans/PLAN-unlimited-writers.md)."""
    got = vars(plan_gate._default_settings())
    assert got["effort"] == "high"
    assert set(got) == {
        "effort",
        "cadence",
        "agent_hint",
        "agent_pushback",
        "judge",
        "notes",
    }, sorted(got)


# ---------------------------------------------------------------- the tip-aware readers, against a real origin


def _tip_repo(tmp_path):
    """(clone, tip): origin carries branch `br` at a commit with QUEUE.md promoting PLAN-a and PLAN-pushed; the clone's working tree then adds PLAN-local, queued first and never committed."""
    env = {
        "PATH": "/usr/bin:/bin",
        "HOME": str(tmp_path),
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@t",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@t",
    }

    def git(*args, cwd):
        return subprocess.run(
            ["git", *args], cwd=cwd, env=env, check=True, capture_output=True, text=True
        ).stdout.strip()

    origin = tmp_path / "origin.git"
    clone = tmp_path / "clone"
    git("init", "-q", "--bare", str(origin), cwd=str(tmp_path))
    git("clone", "-q", str(origin), str(clone), cwd=str(tmp_path))
    git("checkout", "-q", "-b", "br", cwd=str(clone))
    plans = clone / "agent" / "plans"
    plans.mkdir(parents=True)
    (plans / "PLAN-pushed.md").write_text(OPEN, encoding="utf-8")
    (plans / "QUEUE.md").write_text(
        "## Promoted\n\n1. agent/plans/PLAN-gone.md\n2. agent/plans/PLAN-pushed.md\n",
        encoding="utf-8",
    )
    git("add", "-A", cwd=str(clone))
    git("commit", "-q", "-m", "x", cwd=str(clone))
    git("push", "-q", "origin", "br", cwd=str(clone))
    tip = git("rev-parse", "HEAD", cwd=str(clone))
    (plans / "PLAN-local.md").write_text(OPEN, encoding="utf-8")
    (plans / "QUEUE.md").write_text(
        "## Promoted\n\n1. agent/plans/PLAN-local.md\n2. agent/plans/PLAN-pushed.md\n",
        encoding="utf-8",
    )
    return str(clone), tip, env


def test_tip_readers_see_the_pushed_tip_and_queue_head_still_sees_the_working_tree(
    tmp_path, monkeypatch
):
    root, tip, env = _tip_repo(tmp_path)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    assert plan_gate.pushed_tip(root, "br") == tip
    assert plan_gate.pushed_tip(root, "nope") == ""
    assert plan_gate.pushed_tip(root, "") == ""
    assert plan_gate.queue_at(root, tip) == [
        "agent/plans/PLAN-gone.md",
        "agent/plans/PLAN-pushed.md",
    ]
    assert plan_gate.queue_at(root, "") == []
    assert plan_gate.exists_at(root, tip, "agent/plans/PLAN-pushed.md")
    assert not plan_gate.exists_at(root, tip, "agent/plans/PLAN-local.md")
    assert plan_gate.queue_head_at(root, tip) == "agent/plans/PLAN-pushed.md"
    assert plan_gate.queue_head_at(root, "") == ""
    # The Stop hook's readers are the working tree's, unchanged.
    assert plan_gate.queue_head(root) == "agent/plans/PLAN-local.md"
    assert plan_gate.queue(root)[0] == "agent/plans/PLAN-local.md"


def test_merged_plan_prs_refuses_when_gh_cannot_be_spawned(tmp_path, monkeypatch):
    """b3375d46.3: a spawn failure raises past the retry and answers at once with the reason, never an empty list."""
    monkeypatch.setenv("PATH", str(tmp_path))
    got, err = _REAL_MERGED(str(tmp_path))
    assert got is None, got
    assert err.startswith("gh could not run"), err


def test_merged_plan_prs_refuses_when_gh_retry_cannot_be_imported(tmp_path, monkeypatch):
    """b3375d46.2: an unimportable retry helper is an unreadable list, not an empty one."""

    def broken(_name):
        raise ImportError("no such module")

    monkeypatch.setattr(plan_gate.syspath, "import_from_ci", broken)
    got, err = _REAL_MERGED(str(tmp_path))
    assert got is None, got
    assert "gh_retry could not be imported" in err, err


def _limit_stub(tmp_path, monkeypatch, total):
    """A gh stub that answers min(--limit, total) merged PRs and logs each limit it was asked for."""
    stub = tmp_path / "bin" / "gh"
    stub.parent.mkdir()
    log = tmp_path / "limits.log"
    stub.write_text(
        "#!/usr/bin/env python3\n"
        "import json, sys\n"
        "limit = int(sys.argv[sys.argv.index('--limit') + 1])\n"
        "open(%r, 'a').write('%%d\\n' %% limit)\n"
        "n = min(limit, %d)\n"
        "print(json.dumps([{'number': i, 'body': 'Plan: agent/plans/PLAN-p%%d.md' %% i} for i in range(n, 0, -1)]))\n"
        % (str(log), total),
        encoding="utf-8",
    )
    stub.chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (stub.parent, os.environ.get("PATH", "")))
    return log


def test_merged_plan_prs_widens_a_list_that_reached_the_limit(tmp_path, monkeypatch):
    """12e42ca1.2 (and 6ad869fc.2): a list as long as its limit may have cut an older PR off, so the call is repeated wider until gh answers fewer rows than asked; a repository with more merged PRs than the first limit is read whole, never refused for good."""
    monkeypatch.setattr(plan_gate, "MERGED_PR_LIMIT", 2)
    log = _limit_stub(tmp_path, monkeypatch, total=5)
    got, err = _REAL_MERGED(str(tmp_path))
    assert err == "", err
    assert got is not None
    assert [n for n, _plans in got] == [5, 4, 3, 2, 1]
    assert got[-1][1] == ["agent/plans/PLAN-p1.md"]
    assert log.read_text(encoding="utf-8").split() == ["2", "8"]


def test_merged_plan_prs_asks_once_below_the_limit(tmp_path, monkeypatch):
    """12e42ca1.2 control: a list shorter than its limit is complete after one call."""
    monkeypatch.setattr(plan_gate, "MERGED_PR_LIMIT", 8)
    log = _limit_stub(tmp_path, monkeypatch, total=5)
    got, err = _REAL_MERGED(str(tmp_path))
    assert err == "", err
    assert got is not None
    assert len(got) == 5
    assert log.read_text(encoding="utf-8").split() == ["8"]


def test_merged_plan_prs_refuses_at_the_ceiling_instead_of_widening_for_ever(tmp_path, monkeypatch):
    """b9b00cb1.3: a list still full at the ceiling is refused with a stated limit, and the last ask is the ceiling itself."""
    monkeypatch.setattr(plan_gate, "MERGED_PR_LIMIT", 2)
    monkeypatch.setattr(plan_gate, "MERGED_PR_CEILING", 5)
    log = _limit_stub(tmp_path, monkeypatch, total=50)
    got, err = _REAL_MERGED(str(tmp_path))
    assert got is None
    assert "limit of 5" in err, err
    assert log.read_text(encoding="utf-8").split() == ["2", "5"]
