"""The plan gate's shared module (`rediacc_hooks.plan_gate`, box L2 of agent/plans/PLAN-plan-per-pr-loop.md) and the PR-body refresh that writes its `Plan:` line.

The two guards that call `plan_merge_refusal` (the plan-group merge rule, merge groups R2) have their own suites beside them (`guards/test-block_admin_merge.py`, `guards/test-block_push_to_protected_branch.py`); this file pins the module's parsing and the one writer of the link, `.claude/hooks/post-bash/refresh_pr_body.py`, driven through the same stubbed `git`/`gh` world `test_post_bash_differential.py` builds.
"""

import importlib
import json
import pathlib
import re
import subprocess
from typing import Any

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


def test_pr_plan_set_keeps_every_named_plan_and_ignores_an_operational_reason(root):
    """The set is the `Plan:` line's plans; an `Operational-Reason:` line (retired, merge groups R7) adds or removes nothing."""
    body = "Plan: agent/plans/PLAN-a.md, agent/plans/PLAN-b.md"
    want: Any = ((_rel("PLAN-a.md"), _rel("PLAN-b.md")), [])
    assert plan_gate.pr_plan_set(root, body) == want
    assert plan_gate.pr_plan_set(root, body + "\nOperational-Reason: one PR") == want


def test_an_open_prerequisite_joins_the_set_first(tmp_path):
    root = _dep_root(
        tmp_path,
        {
            "PLAN-a.md": _box_plan(opened=0, done=2, depends="PLAN-p.md"),
            "PLAN-p.md": _box_plan(opened=1, done=1),
        },
    )
    body = "Plan: agent/plans/PLAN-a.md"
    assert plan_gate.pr_plan_set(root, body) == ((_rel("PLAN-p.md"), _rel("PLAN-a.md")), [])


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


def test_a_cycle_is_a_named_problem(tmp_path):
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


def test_an_unresolvable_dependency_is_a_problem_naming_its_path(tmp_path):
    root = _dep_root(tmp_path, {"PLAN-a.md": _box_plan(opened=0, done=1, depends="PLAN-zz.md")})
    body = "Plan: agent/plans/PLAN-a.md"
    plans, problems = plan_gate.pr_plan_set(root, body)
    assert plans == (_rel("PLAN-a.md"),)
    assert any("PLAN-zz.md" in p and _rel("PLAN-a.md") in p for p in problems), problems


# ---------------------------------------------------------------- the plan fixtures (shared with test_plan_gate_ceiling and test_wl_boxready)

SETTINGS = "```stop-hook\neffort: on\n```\n"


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
    root = _plan_root(tmp_path, {"a": _xplan()}, ["a"], "```stop-hook\neffort: off\n```\n")
    got, problems = plan_gate.settings_at(root)
    assert got.effort == "off"
    assert problems == []
    empty, problems = plan_gate.settings_at(str(tmp_path / "nowhere"))
    assert empty.effort == plan_gate._planqueue().Settings().effort
    assert problems == []


def test_settings_at_a_non_utf8_queue_falls_back_to_defaults(tmp_path):
    """A QUEUE.md that is not valid UTF-8 falls back to defaults and is reported as a problem; it once raised UnicodeDecodeError through every caller, and then read as silently absent."""
    (tmp_path / "agent" / "plans").mkdir(parents=True)
    (tmp_path / "agent" / "plans" / "QUEUE.md").write_bytes(b"## Settings\n\xff\xfe effort: on\n")
    got, problems = plan_gate.settings_at(str(tmp_path))
    assert got.effort == plan_gate._planqueue().Settings().effort
    assert any("unreadable" in p for p in problems), problems


def test_the_fail_safe_settings_carry_no_batch_keys():
    """The stand-in for an unimportable wl_planqueue carries only the keys something still reads; the batch loop's keys went with it (agent/plans/PLAN-simple-two-tree-loop.md B4), and commit_remind_min left the settings for a constant in code (B5), as the writer limit later left the code entirely (agent/plans/PLAN-unlimited-writers.md)."""
    got = vars(plan_gate._default_settings())
    assert got["effort"] == "on"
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


# ---------------------------------------------------------------- the merge rule is the plan group (merge groups R2, R6, R7; operator decision 2026-12-05: the mode decides)

GROUP_TICK = "    (ticked) 2026-12-05T08:00:00Z by d778be9d: commit:abc1234567 evidence\n"
GROUP_HALF = (
    "### Phase 1: vault verb\n- [x] V1 [writer] the module\n"
    + GROUP_TICK
    + "- [ ] W1 [writer, wire] register it\n  Owns: packages/cli/src/commands/vault.ts\n"
    + "- [ ] L1 [live] bench proof\n"
)
GROUP_LIT_CLI = "import { registerVault } from './commands/vault.js';\n"


def _group_plan(body, first_seen=""):
    seen = "First-Seen: %s\n" % first_seen if first_seen else ""
    return (
        "# PLAN v\nStatus: approved\nOwner: d778be9d\n%sDepends-On: no-dep -- stands alone in this fixture\n"
        "Priority: P2 -- seed\nConcurrency: parallel\nOwns: docs/**\n\n## Boxes\n%s" % (seen, body)
    )


def _group_git(root, *argv):
    return subprocess.run(
        ["git", *argv], cwd=root, capture_output=True, text=True, check=True
    ).stdout.strip()


def _group_commit(root, files):
    for rel, text in files.items():
        p = pathlib.Path(root) / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    _group_git(root, "add", "-A")
    _group_git(root, "commit", "-q", "--allow-empty", "-m", "c")
    return _group_git(root, "rev-parse", "HEAD")


def _group_repo(tmp_path, mode, base_files, head_files):
    """A repository whose `origin/main` is the base commit and whose HEAD adds `head_files`, judged by `.ci/config/plan-groups.json` in `mode`. Returns (root, head sha)."""
    root = tmp_path / "console"
    root.mkdir(parents=True)
    _group_git(root, "init", "-q", "-b", "work")
    _group_git(root, "config", "user.email", "t@example.invalid")
    _group_git(root, "config", "user.name", "t")
    _group_git(root, "config", "commit.gpgsign", "false")
    cfg = {"mode": mode, "wiring": ["packages/cli/src/cli.ts"]}
    files = {
        ".ci/config/plan-groups.json": json.dumps(cfg),
        "packages/cli/src/cli.ts": "export {};\n",
    }
    files.update(base_files)
    base = _group_commit(root, files)
    _group_git(root, "update-ref", "refs/remotes/origin/main", base)
    head = _group_commit(root, head_files)
    return str(root), head


def _lighting(tmp_path, mode):
    """The half-built vault group, dark at the base and lit at the head by the CLI import."""
    return _group_repo(
        tmp_path,
        mode,
        {
            "agent/plans/PLAN-v.md": _group_plan(GROUP_HALF),
            "packages/cli/src/commands/vault.ts": "1\n",
        },
        {"packages/cli/src/cli.ts": GROUP_LIT_CLI},
    )


def test_block_mode_refuses_lighting_a_half_group_and_names_its_key_and_open_boxes(tmp_path):
    root, head = _lighting(tmp_path, "block")
    got = plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "PLAN-v.md#phase-1-vault-verb" in got, got
    assert "open: W1, L1" in got, got
    assert "block mode" in got, got


def test_block_mode_admits_a_dark_half_group_even_when_touched(tmp_path):
    root, head = _group_repo(
        tmp_path,
        "block",
        {
            "agent/plans/PLAN-v.md": _group_plan(GROUP_HALF),
            "packages/cli/src/commands/vault.ts": "1\n",
        },
        {"packages/cli/src/commands/vault.ts": "2\n"},
    )
    assert plan_gate.plan_merge_refusal(root, [], rev=head) == ""


def test_block_mode_refuses_a_shipped_group_reopened(tmp_path):
    done = (
        "### Phase 1: gate\nWire: none -- a gate, live the moment it merges\n- [x] A1 [writer] gate\n"
        + GROUP_TICK
    )
    root, head = _group_repo(
        tmp_path,
        "block",
        {"agent/plans/PLAN-s.md": _group_plan(done)},
        {"agent/plans/PLAN-s.md": _group_plan(done + "- [ ] A2 [writer] one more thing\n")},
    )
    got = plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "SHIPPED-REOPENED" in got, got
    assert "PLAN-s.md#phase-1-gate" in got, got
    assert "new phase" in got, got


LABEL = [{"name": "operational-reason"}]
PR = 7


def _reason_row(root, pr=PR, reason="GitHub cannot rebase; the open boxes settle after the merge"):
    """One row of the operational-reason ledger in `root`'s working tree (CLAUDE.md pr.merge-condition: the label's reason is a row there)."""
    path = pathlib.Path(root) / plan_gate.OPERATIONAL_LEDGER
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps({"pr": pr, "reason": reason}) + "\n")


def _commit_reason_row(root, pr=PR):
    """A reason row committed on the PR branch; returns the new head."""
    _reason_row(root, pr=pr)
    _group_git(pathlib.Path(root), "add", "--", plan_gate.OPERATIONAL_LEDGER)
    _group_git(pathlib.Path(root), "commit", "-q", "-m", "row")
    return _group_git(pathlib.Path(root), "rev-parse", "HEAD")


def test_an_operational_reason_body_line_changes_nothing(tmp_path):
    """R7: no body line admits a merge. The body is not an argument any more, and the body-line parser is gone."""
    root, head = _lighting(tmp_path, "block")
    assert plan_gate.plan_merge_refusal(root, [], rev=head)
    assert not hasattr(plan_gate, "has_operational_reason")
    assert not hasattr(plan_gate, "OPERATIONAL_REASON")
    assert not hasattr(plan_gate, "merged_plan_prs")


@pytest.mark.parametrize(
    "labels",
    [LABEL, ["operational-reason"], [{"name": "Operational-Reason"}, {"name": "bug"}]],
)
def test_the_operational_reason_label_admits_a_refused_group(tmp_path, labels, capsys):
    """Ruling ASKED:2026-12-09T11:13Z: the open-box escape is the PR label, read from `gh pr view --json labels`."""
    root, head = _lighting(tmp_path, "block")
    head = _commit_reason_row(root)
    assert plan_gate.plan_merge_refusal(root, labels, rev=head, pr=PR) == ""
    err = capsys.readouterr().err
    assert "operational-reason" in err, err
    assert "agent/ledgers/operational-reasons.jsonl" in err, err


@pytest.mark.parametrize(
    "rows",
    [
        [],
        [{"pr": 8, "reason": "another PR's reason"}],
        [{"pr": PR, "reason": ""}],
        [{"pr": PR}],
        ["not an object"],
    ],
)
def test_the_label_without_a_ledger_row_for_the_pr_refuses_and_names_the_row(tmp_path, rows):
    """Review f4b0e9f3.1: the label admits a group only when the ledger has a row with a reason for that PR, and the refusal names the missing row."""
    root, head = _lighting(tmp_path, "block")
    path = pathlib.Path(root) / plan_gate.OPERATIONAL_LEDGER
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(r) + "\n" for r in rows) + "{broken\n", encoding="utf-8")
    _group_git(pathlib.Path(root), "add", "--", plan_gate.OPERATIONAL_LEDGER)
    _group_git(pathlib.Path(root), "commit", "-q", "-m", "rows")
    head = _group_git(pathlib.Path(root), "rev-parse", "HEAD")
    got = plan_gate.plan_merge_refusal(root, LABEL, rev=head, pr=PR)
    assert "PLAN-v.md#phase-1-vault-verb" in got, got
    assert plan_gate.OPERATIONAL_LEDGER in got, got
    assert '"pr": 7' in got, got


def test_the_label_with_no_ledger_file_refuses(tmp_path):
    root, head = _lighting(tmp_path, "block")
    got = plan_gate.plan_merge_refusal(root, LABEL, rev=head, pr=PR)
    assert plan_gate.OPERATIONAL_LEDGER in got, got


def test_a_working_tree_row_never_admits_a_named_revision(tmp_path):
    """Review 74d24f08.1: with a revision named, only the ledger that revision carries counts; a row this checkout holds uncommitted admits nothing there, and admits the working-tree reading (`rev=""`)."""
    root, head = _lighting(tmp_path, "block")
    _reason_row(root)
    assert plan_gate.OPERATIONAL_LEDGER in plan_gate.plan_merge_refusal(
        root, LABEL, rev=head, pr=PR
    )
    assert plan_gate.plan_merge_refusal(root, LABEL, pr=PR) == ""


def test_the_label_with_no_pr_number_refuses(tmp_path):
    """A caller that cannot name the PR cannot match a row, so the label admits nothing."""
    root, head = _lighting(tmp_path, "block")
    _reason_row(root)
    got = plan_gate.plan_merge_refusal(root, LABEL, rev=head)
    assert plan_gate.OPERATIONAL_LEDGER in got, got


@pytest.mark.parametrize("pr", [PR, "7", "#7"])
def test_a_ledger_row_committed_at_the_head_counts(tmp_path, pr):
    """A row committed on the PR branch counts as well as one in the working tree, and the PR number may be spelled as a string."""
    root, head = _lighting(tmp_path, "block")
    head = _commit_reason_row(root, pr=pr)
    (pathlib.Path(root) / plan_gate.OPERATIONAL_LEDGER).unlink()
    assert plan_gate.plan_merge_refusal(root, LABEL, rev=head, pr=PR) == ""


@pytest.mark.parametrize("labels", [[], [{"name": "bug"}], ["release", "bump-minor"]])
def test_without_the_label_the_refused_group_refuses_and_names_the_label(tmp_path, labels):
    root, head = _lighting(tmp_path, "block")
    got = plan_gate.plan_merge_refusal(root, labels, rev=head)
    assert "PLAN-v.md#phase-1-vault-verb" in got, got
    assert "`operational-reason` label" in got, got


@pytest.mark.parametrize("labels", [None, "operational-reason", {"name": "operational-reason"}])
def test_unreadable_labels_refuse_a_refused_group(tmp_path, labels):
    root, head = _lighting(tmp_path, "block")
    got = plan_gate.plan_merge_refusal(root, labels, rev=head)
    assert "labels could not be read" in got, got
    assert "PLAN-v.md#phase-1-vault-verb" in got, got


def test_the_label_admits_a_shipped_group_reopened(tmp_path):
    done = (
        "### Phase 1: gate\nWire: none -- a gate, live the moment it merges\n- [x] A1 [writer] gate\n"
        + GROUP_TICK
    )
    root, head = _group_repo(
        tmp_path,
        "block",
        {"agent/plans/PLAN-s.md": _group_plan(done)},
        {"agent/plans/PLAN-s.md": _group_plan(done + "- [ ] A2 [writer] one more thing\n")},
    )
    assert "SHIPPED-REOPENED" in plan_gate.plan_merge_refusal(root, [], rev=head)
    head = _commit_reason_row(root)
    assert plan_gate.plan_merge_refusal(root, LABEL, rev=head, pr=PR) == ""


def test_the_label_never_admits_a_shape_row(tmp_path):
    root, head = _group_repo(
        tmp_path,
        "advisory",
        {"docs/x.md": "x\n"},
        {"agent/plans/PLAN-n.md": _group_plan("- [ ] A1 [writer] x\n", "2026-12-06")},
    )
    got = plan_gate.plan_merge_refusal(root, LABEL, rev=head)
    assert "SHAPE" in got, got


def test_the_label_never_admits_an_unreadable_mode(tmp_path):
    root, _head = _lighting(tmp_path, "block")
    assert "mode cannot be read" in plan_gate.plan_merge_refusal(root, LABEL, rev="no-such-rev")


def test_a_clean_merge_needs_no_label_and_unreadable_labels_do_not_matter(tmp_path):
    """Control: with no refusing row the labels are never consulted."""
    root, head = _lighting(tmp_path, "advisory")
    assert plan_gate.plan_merge_refusal(root, None, rev=head) == ""


def test_advisory_mode_prints_the_rows_and_refuses_nothing(tmp_path, capsys):
    root, head = _lighting(tmp_path, "advisory")
    assert plan_gate.plan_merge_refusal(root, [], rev=head) == ""
    err = capsys.readouterr().err
    assert "plan groups (advisory, refuses nothing)" in err, err
    assert "1 row(s) would refuse in block mode" in err, err
    assert "PLAN-v.md#phase-1-vault-verb" in err, err


def test_a_shape_row_refuses_in_advisory_mode_too(tmp_path):
    root, head = _group_repo(
        tmp_path,
        "advisory",
        {"docs/x.md": "x\n"},
        {"agent/plans/PLAN-n.md": _group_plan("- [ ] A1 [writer] x\n", "2026-12-06")},
    )
    got = plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "SHAPE" in got, got
    assert "advisory mode" in got, got


def test_an_unresolvable_merge_base_ref_fails_closed_in_every_mode(tmp_path):
    for mode in ("block", "advisory"):
        root, head = _lighting(tmp_path / mode, mode)
        _group_git(root, "update-ref", "-d", "refs/remotes/origin/main")
        got = plan_gate.plan_merge_refusal(root, [], rev=head)
        assert "mode cannot be read" in got, got
        assert "origin/main" in got, got


def test_the_mode_is_read_at_the_judged_refs_not_the_working_tree(tmp_path):
    root, head = _lighting(tmp_path, "block")
    cfg = pathlib.Path(root) / ".ci" / "config" / "plan-groups.json"
    cfg.write_text(json.dumps({"mode": "advisory", "wiring": []}), encoding="utf-8")
    got = plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "PLAN-v.md#phase-1-vault-verb" in got, got
    assert "block mode" in got, got


def test_a_pr_head_that_commits_advisory_cannot_loosen_a_block_base(tmp_path):
    loosened = json.dumps({"mode": "advisory", "wiring": ["packages/cli/src/cli.ts"]})
    root, head = _group_repo(
        tmp_path,
        "block",
        {
            "agent/plans/PLAN-v.md": _group_plan(GROUP_HALF),
            "packages/cli/src/commands/vault.ts": "1\n",
        },
        {"packages/cli/src/cli.ts": GROUP_LIT_CLI, ".ci/config/plan-groups.json": loosened},
    )
    got = plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "PLAN-v.md#phase-1-vault-verb" in got, got
    assert "block mode" in got, got


def test_a_head_that_switches_to_block_is_judged_in_block_mode(tmp_path):
    tightened = json.dumps({"mode": "block", "wiring": ["packages/cli/src/cli.ts"]})
    root, head = _group_repo(
        tmp_path,
        "advisory",
        {
            "agent/plans/PLAN-v.md": _group_plan(GROUP_HALF),
            "packages/cli/src/commands/vault.ts": "1\n",
        },
        {"packages/cli/src/cli.ts": GROUP_LIT_CLI, ".ci/config/plan-groups.json": tightened},
    )
    got = plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "block mode" in got, got


def test_a_mode_file_the_base_lacks_is_read_at_the_head_alone(tmp_path):
    root, _ = _lighting(tmp_path, "block")
    dark = _group_git(root, "rev-parse", "refs/remotes/origin/main")
    _group_git(root, "checkout", "-q", "--detach", dark)
    _group_git(root, "rm", "-q", ".ci/config/plan-groups.json")
    _group_git(root, "commit", "-q", "-m", "no config")
    _group_git(root, "update-ref", "refs/remotes/origin/main", "HEAD")
    cfg = {"mode": "block", "wiring": ["packages/cli/src/cli.ts"]}
    head = _group_commit(
        root,
        {".ci/config/plan-groups.json": json.dumps(cfg), "packages/cli/src/cli.ts": GROUP_LIT_CLI},
    )
    got = plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "block mode" in got, got


def test_a_pr_head_that_drops_a_wiring_file_cannot_darken_a_group(tmp_path):
    dropped = json.dumps({"mode": "block", "wiring": ["packages/other.ts"]})
    root, head = _group_repo(
        tmp_path,
        "block",
        {
            "agent/plans/PLAN-v.md": _group_plan(GROUP_HALF),
            "packages/cli/src/commands/vault.ts": "1\n",
        },
        {"packages/cli/src/cli.ts": GROUP_LIT_CLI, ".ci/config/plan-groups.json": dropped},
    )
    got = plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "PLAN-v.md#phase-1-vault-verb" in got, got


def test_an_unimportable_gate_refuses_only_in_block_mode(tmp_path, monkeypatch, capsys):
    def broken(name):
        raise ImportError("planted: %s" % name)

    for mode in ("block", "advisory"):
        root, head = _lighting(tmp_path / mode, mode)
        monkeypatch.setattr(syspath, "import_from_ci", broken)
        got = plan_gate.plan_merge_refusal(root, [], rev=head)
        monkeypatch.undo()
        if mode == "block":
            assert "could not be imported" in got, got
            assert "planted" in got, got
        else:
            assert got == "", got
            assert "could not be imported" in capsys.readouterr().err


def test_an_unreadable_mode_fails_closed(tmp_path):
    root, _ = _lighting(tmp_path, "block")
    head = _group_commit(root, {".ci/config/plan-groups.json": '{"mode": "sometimes"}'})
    assert "mode cannot be read" in plan_gate.plan_merge_refusal(root, [], rev=head)
    head = _group_commit(root, {".ci/config/plan-groups.json": "not json"})
    assert "mode cannot be read" in plan_gate.plan_merge_refusal(root, [], rev=head)
    _group_git(root, "rm", "-q", ".ci/config/plan-groups.json")
    _group_git(root, "commit", "-q", "-m", "drop config")
    head = _group_git(root, "rev-parse", "HEAD")
    assert "mode cannot be read" in plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "mode cannot be read" in plan_gate.plan_merge_refusal(root, [], rev="no-such-rev")


def _groups_module():
    return syspath.import_from_ci("rediacc_ci.quality.plan_groups")


def _treeless_submodule_world(tmp_path):
    """A console whose gitlink `private/sm` moves A -> B, where the local submodule clone holds commit B but not B's root tree: the commit resolves and `ls-tree` fails. Returns (root, base sha, head sha)."""
    root = tmp_path / "console"
    sub = root / "private" / "sm"
    sub.mkdir(parents=True)
    for repo in (root, sub):
        _group_git(repo, "init", "-q", "-b", "work")
        _group_git(repo, "config", "user.email", "t@example.invalid")
        _group_git(repo, "config", "user.name", "t")
        _group_git(repo, "config", "commit.gpgsign", "false")
    a = _group_commit(sub, {"a.go": "package a\n"})
    b = _group_commit(sub, {"b.go": "package b\n"})
    tree = _group_git(sub, "rev-parse", "%s^{tree}" % b)
    (sub / ".git" / "objects" / tree[:2] / tree[2:]).unlink()
    shas = []
    for link in (a, b):
        _group_git(root, "update-index", "--add", "--cacheinfo", "160000,%s,private/sm" % link)
        _group_git(root, "commit", "-q", "-m", "gitlink")
        shas.append(_group_git(root, "rev-parse", "HEAD"))
    return root, shas[0], shas[1]


def test_a_submodule_whose_tree_cannot_be_listed_is_unknown_not_empty(tmp_path):
    groups = _groups_module()
    root, base, head = _treeless_submodule_world(tmp_path)
    changed, unknown = groups.changed_paths(groups.Tree(root, base), groups.Tree(root, head))
    assert unknown == ["private/sm"], (changed, unknown)
    assert "private/sm" in changed


def test_a_tree_that_cannot_be_listed_raises_rather_than_reading_empty(tmp_path):
    groups = _groups_module()
    root, _base, _head = _treeless_submodule_world(tmp_path)
    sub = root / "private" / "sm"
    t = groups.Tree(sub, _group_git(sub, "rev-parse", "HEAD"))
    with pytest.raises(groups.UnknownReadError):
        assert t.entries is None
    with pytest.raises(groups.UnknownReadError):
        t.blob_ids("")


def test_an_unexpected_verdict_error_refuses_in_block_mode_and_only_prints_in_advisory(
    tmp_path, monkeypatch, capsys
):
    groups = _groups_module()

    def broken(*_a, **_k):
        raise RuntimeError("planted verdict crash")

    for mode in ("block", "advisory"):
        root, head = _lighting(tmp_path / mode, mode)
        monkeypatch.setattr(groups, "verdict", broken)
        got = plan_gate.plan_merge_refusal(root, [], rev=head)
        monkeypatch.undo()
        if mode == "block":
            assert "planted verdict crash" in got, got
            assert "RuntimeError" in got, got
        else:
            assert got == "", got
            assert "planted verdict crash" in capsys.readouterr().err


def test_a_git_error_reading_the_base_mode_fails_closed(tmp_path):
    root, head = _lighting(tmp_path, "block")
    base = _group_git(root, "rev-parse", "refs/remotes/origin/main")
    tree = _group_git(root, "rev-parse", "%s^{tree}" % base)
    (pathlib.Path(root) / ".git" / "objects" / tree[:2] / tree[2:]).unlink()
    got = plan_gate.plan_merge_refusal(root, [], rev=head)
    assert "mode cannot be read" in got, got
    assert "git could not list" in got, got


def test_a_cannot_run_verdict_refuses_only_in_block_mode(tmp_path, monkeypatch, capsys):
    groups = _groups_module()

    def cannot(*_a, **_k):
        raise groups.CannotRunError("planted cannot-run")

    for mode in ("block", "advisory"):
        root, head = _lighting(tmp_path / mode, mode)
        monkeypatch.setattr(groups, "verdict", cannot)
        got = plan_gate.plan_merge_refusal(root, [], rev=head)
        monkeypatch.undo()
        if mode == "block":
            assert "the plan groups cannot be judged: planted cannot-run" in got, got
        else:
            assert got == "", got
            assert "the plan groups cannot be judged: planted cannot-run" in capsys.readouterr().err
