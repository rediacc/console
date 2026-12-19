"""Every commit the land tool writes itself names an epic (worklist #dca1e56b).

`check:ci-pr-task-trailers` listed 34 land-written commits on 1121-1 with no `PR-TASK:` trailer: `chore(land): regenerate <outputs> after the landing ticks` (the follow-up generate of `land_followups.second_generate`, which wrote no trailer at all) and `chore(land): place new tests on their shards after lease batch ...` (`worktree_land_run._commit_moved`, whose trailers came only from the landed messages, so a batch whose messages carried none committed none). A commit with no trailer belongs to no epic, so no epic review reads it.

The rule both writers now share is `worktree_land_run.pr_task_line`: the one epic the landed commits share, otherwise the declared landing-tooling epic `LAND_EPIC`.
"""

from __future__ import annotations

import json
import pathlib
import re
import subprocess

from rediacc_ci.dev import land_followups as lf
from rediacc_ci.dev import worktree_land_run as wlr

REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]
TRAILER = re.compile(r"^PR-TASK:[ \t]*([0-9a-f]{6,32})[ \t]*$", re.MULTILINE)


def git(root, *args):
    return subprocess.run(
        ["git", *args], cwd=str(root), check=True, capture_output=True, text=True
    ).stdout


def fixture(tmp_path):
    root = tmp_path / "repo"
    (root / "agent").mkdir(parents=True)
    git(root, "init", "-q")
    for key, value in (("user.email", "t@t"), ("user.name", "t")):
        git(root, "config", key, value)
    (root / "agent" / "INDEX.md").write_text("index\n")
    (root / "code.txt").write_text("a\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "base")
    return root


def landed(root, message):
    (root / "code.txt").write_text((root / "code.txt").read_text() + "b\n")
    git(root, "commit", "-qam", message)
    return git(root, "rev-parse", "HEAD").strip()


def gen(root):
    (root / "agent" / "INDEX.md").write_text("index2\n")
    return 0, ""


def test_land_epic_is_declared_in_the_epic_ledger():
    ids = set()
    for line in (REPO_ROOT / "agent" / "worklist" / "epics.jsonl").read_text().splitlines():
        try:
            ids.add(json.loads(line).get("id"))
        except (ValueError, AttributeError):
            continue
    assert wlr.LAND_EPIC in ids


def test_trailers_of_messages_with_no_pr_task_name_the_land_epic():
    assert wlr._trailers(["chore: x\n\nRelease-Note: none -- x\n", ""]) == [
        "PR-TASK: %s" % wlr.LAND_EPIC
    ]
    assert wlr._trailers([]) == ["PR-TASK: %s" % wlr.LAND_EPIC]


def test_trailers_of_messages_sharing_one_epic_keep_it_and_the_plan_boxes():
    got = wlr._trailers(
        [
            "feat: a\n\nPR-TASK: 1d805023\nPlan-Box: PLAN-a.md#12345678 clauses=all\n",
            "feat: b\n\nPR-TASK: 1d805023\nPlan-Box: none -- a fixture serving no box\n",
        ]
    )
    assert got == [
        "PR-TASK: 1d805023",
        "Plan-Box: PLAN-a.md#12345678 clauses=all",
        "Plan-Box: none -- a fixture serving no box",
    ]


def test_trailers_of_messages_naming_several_epics_name_the_land_epic_once():
    got = wlr._trailers(["feat: a\n\nPR-TASK: 1d805023\n", "feat: b\n\nPR-TASK: 0f9e8d7c\n"])
    assert [line for line in got if line.startswith("PR-TASK:")] == ["PR-TASK: %s" % wlr.LAND_EPIC]


def test_the_shard_commit_of_a_batch_with_no_trailer_names_the_land_epic(tmp_path):
    root = fixture(tmp_path)
    (root / "code.txt").write_text("moved\n")
    run = wlr.Runner(lambda _line: None)
    assert wlr._commit_moved(
        root, run, ["code.txt"], "chore(land): place new tests", "Body.", ["chore: x\n"]
    )
    assert TRAILER.findall(git(root, "log", "-1", "--format=%B")) == [wlr.LAND_EPIC]


def test_the_followup_generate_commit_names_the_landed_epic(tmp_path):
    root = fixture(tmp_path)
    sha = landed(root, "feat: x\n\nPR-TASK: 1d805023\n")
    lines: list[str] = []
    lf.run(
        root,
        "abcdef012345",
        [sha],
        [],
        generate_fn=gen,
        tick_fn=lambda *_a: (0, ""),
        emit=lines.append,
    )
    assert "step followup generate rc=0" in lines
    message = git(root, "log", "-1", "--format=%B")
    assert message.startswith("chore(land): regenerate agent/INDEX.md after the landing ticks")
    assert TRAILER.findall(message) == ["1d805023"]


def test_the_followup_generate_commit_with_no_landed_epic_names_the_land_epic(tmp_path):
    root = fixture(tmp_path)
    rc, _detail = lf.second_generate(root, gen)
    assert rc == 0
    assert TRAILER.findall(git(root, "log", "-1", "--format=%B")) == [wlr.LAND_EPIC]


def test_a_bare_pr_task_line_never_names_an_empty_epic():
    assert wlr.pr_task_line(["feat: a\n\nPR-TASK:\n"]) == "PR-TASK: %s" % wlr.LAND_EPIC
    assert wlr.pr_task_line(["feat: a\n\nPR-TASK:   \n", "feat: b\n\nPR-TASK: 1d805023\n"]) == (
        "PR-TASK: 1d805023"
    )


def test_the_followup_generate_commit_with_trailers_naming_no_epic_names_the_land_epic(tmp_path):
    root = fixture(tmp_path)
    rc, _detail = lf.second_generate(root, gen, trailers=["Plan-Box: none -- a fixture"])
    assert rc == 0
    assert TRAILER.findall(git(root, "log", "-1", "--format=%B")) == [wlr.LAND_EPIC]


def test_the_followup_generate_commit_over_several_epics_names_the_land_epic_once(tmp_path):
    root = fixture(tmp_path)
    rc, _detail = lf.second_generate(root, gen, trailers=["PR-TASK: 1d805023", "PR-TASK: 0f9e8d7c"])
    assert rc == 0
    assert TRAILER.findall(git(root, "log", "-1", "--format=%B")) == [wlr.LAND_EPIC]
