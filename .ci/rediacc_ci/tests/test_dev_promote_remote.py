"""ops-promote-draft.yml's judge (merge groups MG9, design D5), driven with a fake gh, a fake git and a fake plan-groups verdict.

Every refusing branch has a control: the same fixture with the one defect removed reaches the promotion, so a refusal test can never pass because the judge refuses everything.
"""

from __future__ import annotations

import json
import sys

import pytest

from rediacc_ci.core import ghx
from rediacc_ci.dev import promote_remote as pr_mod
from rediacc_ci.well_known import GH_ORIGIN, GH_REPO

REPO = GH_REPO
HEAD = "a" * 40
TIP = "b" * 40
BASE = "c" * 40
TODAY = "1205"
GREEN_RUN = {"status": "completed", "conclusion": "success"}


def draft(number=9, head="1205-2", sha=HEAD, labels=()):
    return {
        "number": number,
        "isDraft": True,
        "headRefName": head,
        "headRefOid": sha,
        "labels": [{"name": n} for n in labels],
    }


def ready(number=8, head="1205-1", sha="e" * 40):
    return {
        "number": number,
        "isDraft": False,
        "headRefName": head,
        "headRefOid": sha,
        "labels": [],
    }


class World:
    """The fake GitHub and git: every write recorded in order."""

    def __init__(
        self,
        *,
        prs=None,
        runs=None,
        ahead=True,
        behind=False,
        heads=None,
        all_heads=(),
        comments=(),
        list_rc=0,
        run_rc=0,
        ready_rc=0,
    ):
        self.prs = [draft()] if prs is None else prs
        self.runs = {"ci.yml": [GREEN_RUN], "cd-release-edge.yml": [GREEN_RUN], **(runs or {})}
        self.ahead, self.behind = ahead, behind
        # Remote heads: name -> sha.
        self.heads = {"main": TIP, "1205-2": HEAD, **(heads or {})}
        self.all_heads = list(all_heads)
        self.comments = list(comments)
        self.list_rc, self.run_rc, self.ready_rc = list_rc, run_rc, ready_rc
        self.writes: list[tuple] = []
        self.calls: list[list[str]] = []

    def gh(self, args, **_kwargs):
        self.calls.append(list(args))

        def ok(out):
            return ghx.GhResult(
                ["gh", *args], 0, out if isinstance(out, str) else json.dumps(out), ""
            )

        def bad(text="HTTP 502 Bad Gateway"):
            return ghx.GhResult(["gh", *args], 1, "", text)

        def opt(name):
            return args[args.index(name) + 1] if name in args else None

        if args[:2] == ["pr", "list"] and opt("--state") == "open" and opt("--head"):
            return ok(
                [{"number": p["number"]} for p in self.prs if p["headRefName"] == opt("--head")]
            )
        if args[:2] == ["pr", "list"] and opt("--state") == "open":
            return ok(self.prs) if self.list_rc == 0 else bad("HTTP 401 Bad credentials")
        if args[:2] == ["pr", "list"] and opt("--state") == "all":
            names = [p["headRefName"] for p in self.prs] + self.all_heads
            return ok([{"headRefName": n} for n in names])
        if args[:2] == ["run", "list"]:
            if self.run_rc:
                return bad()
            sha = opt("--commit")
            rows = self.runs.get(opt("--workflow"), [])
            return ok([{"databaseId": 900 + i, "headSha": sha, **r} for i, r in enumerate(rows)])
        if args[:2] == ["pr", "view"]:
            return ok({"comments": [{"body": b} for b in self.comments]})
        if args[:2] == ["pr", "ready"]:
            self.writes.append(("ready", args[2]))
            return ok("") if self.ready_rc == 0 else bad("HTTP 422")
        if args[:2] == ["pr", "edit"]:
            self.writes.append(("label", args[2], args[3], args[4]))
            return ok("")
        if args[:2] == ["pr", "comment"]:
            body = opt("--body")
            self.writes.append(("comment", args[2], body))
            return ok("")
        if args[:2] == ["pr", "create"]:
            self.writes.append(("draft", opt("--head"), "--draft" in args))
            return ok("%s/%s/pull/10\n" % (GH_ORIGIN, REPO))
        if args[0] == "api" and "git/refs" in " ".join(args):
            fields = dict(a.split("=", 1) for a in args if "=" in a)
            self.writes.append(("ref", fields["ref"], fields["sha"]))
            return ok("{}")
        raise AssertionError("unexpected gh call %r" % (args,))

    def git(self, args):
        if args[0] == "fetch":
            return 0, ""
        if args[:2] == ["rev-parse", "--verify"]:
            return 0, TIP + "\n"
        if args[0] == "cherry":
            return 0, ("+ %s\n" % HEAD) if self.ahead else ("- %s\n" % HEAD)
        if args[:2] == ["merge-base", "--is-ancestor"]:
            return (1 if self.behind else 0), ""
        if args[0] == "merge-base":
            return 0, BASE + "\n"
        if args[0] == "ls-remote":
            return 0, "".join(
                "%s\trefs/heads/%s\n" % (sha, name) for name, sha in self.heads.items()
            )
        raise AssertionError("unexpected git call %r" % (args,))


class Verdict:
    def __init__(self, rows=()):
        self.rows = list(rows)
        self.seen = []

    def __call__(self, base, head):
        self.seen.append((base, head))
        return self.rows


def run(world, tmp_path, *, on=True, verdict=None, loader=None):
    (tmp_path / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    (tmp_path / ".ci" / "config" / "merge-loop.json").write_text(
        json.dumps({"auto_merge": False, "promote_draft": on}), encoding="utf-8"
    )
    verdict = Verdict() if verdict is None else verdict
    return pr_mod.run(
        tmp_path,
        gh=world.gh,
        git=world.git,
        env={"GITHUB_REPOSITORY": REPO},
        load_verdict=loader or (lambda: verdict),
        today=TODAY,
    )


def kinds(world):
    return [w[0] for w in world.writes]


# ---- the switch --------------------------------------------------------------------


def test_promote_draft_false_is_a_full_no_op(tmp_path, capfd):
    world = World()
    assert run(world, tmp_path, on=False) == 0
    assert world.calls == []
    assert world.writes == []
    assert "promote_draft is false" in capfd.readouterr().err


def test_control_promote_draft_true_promotes(tmp_path):
    world = World()
    assert run(world, tmp_path) == 0
    assert "ready" in kinds(world)


# ---- which draft --------------------------------------------------------------------


def test_no_draft_does_nothing(tmp_path):
    world = World(prs=[])
    assert run(world, tmp_path) == 0
    assert world.writes == []


def test_two_drafts_refuse(tmp_path, capfd):
    world = World(prs=[draft(9, "1205-2"), draft(10, "1205-3")])
    assert run(world, tmp_path) == 1
    assert world.writes == []
    assert "#9" in capfd.readouterr().err


def test_an_open_landing_pr_holds_the_draft(tmp_path, capfd):
    world = World(prs=[ready(), draft()])
    assert run(world, tmp_path) == 0
    assert world.writes == []
    assert "#8" in capfd.readouterr().err


def test_gh_failing_to_list_is_a_failure(tmp_path, capfd):
    world = World(list_rc=1)
    assert run(world, tmp_path) == 1
    assert "Bad credentials" in capfd.readouterr().err


# ---- the release ------------------------------------------------------------------------


@pytest.mark.parametrize(
    "runs",
    [
        {"cd-release-edge.yml": [{"status": "completed", "conclusion": "failure"}]},
        {"ci.yml": [{"status": "in_progress", "conclusion": None}]},
        {"cd-release-edge.yml": []},
    ],
)
def test_a_red_release_does_nothing(tmp_path, runs, capfd):
    world = World(runs=runs)
    assert run(world, tmp_path) == 0
    assert world.writes == []
    assert "release" in capfd.readouterr().err


def test_a_release_gh_cannot_read_is_a_failure_not_a_wait(tmp_path, capfd):
    world = World(run_rc=1)
    assert run(world, tmp_path) == 1
    assert world.writes == []
    assert "gh could not list" in capfd.readouterr().err


def test_the_release_is_judged_at_the_main_tip(tmp_path):
    world = World()
    run(world, tmp_path)
    commits = {c[c.index("--commit") + 1] for c in world.calls if c[:2] == ["run", "list"]}
    assert commits == {TIP}


def test_a_draft_with_nothing_ahead_of_main_idles(tmp_path):
    world = World(ahead=False)
    assert run(world, tmp_path) == 0
    assert world.writes == []


# ---- plan groups ---------------------------------------------------------------------


def test_a_lit_half_group_does_nothing_and_comments_why(tmp_path):
    rows = [
        {"kind": "refused", "group": "PLAN-x.md#phase-1", "detail": "lit with 2 open boxes"},
        {"kind": "carried", "group": "PLAN-y.md#all", "detail": "untouched"},
    ]
    verdict = Verdict(rows)
    world = World()
    assert run(world, tmp_path, verdict=verdict) == 0
    assert kinds(world) == ["comment"]
    body = world.writes[0][2]
    assert "PLAN-x.md#phase-1" in body
    assert "lit with 2 open boxes" in body
    assert "PLAN-y.md#all" not in body
    assert verdict.seen == [(BASE, HEAD)]


def test_a_shipped_and_reopened_group_also_holds_the_draft(tmp_path):
    world = World()
    assert (
        run(
            world, tmp_path, verdict=Verdict([{"kind": "shipped-reopened", "group": "PLAN-z.md#p"}])
        )
        == 0
    )
    assert kinds(world) == ["comment"]


def test_control_carried_and_finding_rows_do_not_hold_the_draft(tmp_path):
    rows = [{"kind": "carried", "group": "g1"}, {"kind": "finding", "group": "g2"}]
    world = World()
    assert run(world, tmp_path, verdict=Verdict(rows)) == 0
    assert "ready" in kinds(world)


def test_the_same_refusal_is_not_commented_twice(tmp_path):
    rows = [{"kind": "refused", "group": "PLAN-x.md#phase-1", "detail": "lit"}]
    first = World()
    run(first, tmp_path, verdict=Verdict(rows))
    body = first.writes[0][2]
    again = World(comments=[body])
    assert run(again, tmp_path, verdict=Verdict(rows)) == 0
    assert again.writes == []


def test_a_row_object_with_a_kind_attribute_is_read(tmp_path):
    class Row:
        kind = "refused"
        group = "PLAN-o.md#all"
        detail = "lit"

    world = World()
    assert run(world, tmp_path, verdict=Verdict([Row()])) == 0
    assert kinds(world) == ["comment"]


def test_a_missing_plan_groups_module_fails_closed(tmp_path, capfd, monkeypatch):
    monkeypatch.setitem(sys.modules, "rediacc_ci.quality.plan_groups", None)
    world = World()
    assert run(world, tmp_path, loader=pr_mod.load_verdict) == 1
    assert world.writes == []
    assert "plan_groups" in capfd.readouterr().err


def test_a_module_without_verdict_fails_closed(tmp_path, capfd, monkeypatch):
    monkeypatch.setitem(
        sys.modules, "rediacc_ci.quality.plan_groups", type(sys)("rediacc_ci.quality.plan_groups")
    )
    world = World()
    assert run(world, tmp_path, loader=pr_mod.load_verdict) == 1
    assert world.writes == []
    assert "verdict" in capfd.readouterr().err


def test_a_verdict_that_raises_fails_closed(tmp_path, capfd):
    def boom(_base, _head):
        raise RuntimeError("cannot read the plans")

    world = World()
    assert run(world, tmp_path, verdict=boom) == 1
    assert world.writes == []
    assert "cannot read the plans" in capfd.readouterr().err


# ---- behind main ------------------------------------------------------------------------


def test_a_behind_head_is_labelled_and_not_promoted(tmp_path):
    world = World(behind=True)
    assert run(world, tmp_path) == 0
    assert world.writes == [("label", "9", "--add-label", "needs-rebase")]


def test_a_behind_head_already_labelled_is_not_labelled_again(tmp_path):
    world = World(behind=True, prs=[draft(labels=["needs-rebase"])])
    assert run(world, tmp_path) == 0
    assert world.writes == []


# ---- the green path -----------------------------------------------------------------------


def test_the_green_path_runs_ready_ref_draft_comment_in_order(tmp_path):
    world = World(all_heads=["1205-1"])
    assert run(world, tmp_path) == 0
    assert kinds(world) == ["ready", "ref", "draft", "comment"]
    assert world.writes[1] == ("ref", "refs/heads/1205-3", HEAD)
    assert world.writes[2] == ("draft", "1205-3", True)
    assert "1205-3" in world.writes[3][2]


def test_a_labelled_draft_now_current_loses_the_label_first(tmp_path):
    world = World(prs=[draft(labels=["needs-rebase"])])
    assert run(world, tmp_path) == 0
    assert kinds(world) == ["label", "ready", "ref", "draft", "comment"]
    assert world.writes[0] == ("label", "9", "--remove-label", "needs-rebase")


def test_an_existing_next_draft_is_not_opened_twice(tmp_path):
    # A rerun after a promotion: the ready PR and its next draft share the head.
    world = World(prs=[ready(9, "1205-2", HEAD), draft(10, "1205-3", HEAD)])
    assert run(world, tmp_path) == 0
    assert world.writes == []


def test_a_branch_already_cut_at_the_head_is_reused_not_recut(tmp_path):
    world = World(heads={"1205-3": HEAD})
    assert run(world, tmp_path) == 0
    assert kinds(world) == ["ready", "draft", "comment"]
    assert world.writes[1] == ("draft", "1205-3", True)


def test_a_rerun_after_the_ref_resumes_at_the_draft(tmp_path):
    # The previous run readied #9 and cut 1205-3, then stopped before opening the draft.
    world = World(prs=[ready(9, "1205-2", HEAD)], heads={"1205-3": HEAD})
    assert run(world, tmp_path) == 0
    assert kinds(world) == ["draft", "comment"]


def test_a_failed_ready_stops_before_the_ref(tmp_path, capfd):
    world = World(ready_rc=1)
    assert run(world, tmp_path) == 1
    assert kinds(world) == ["ready"]
    assert "#9" in capfd.readouterr().err


def test_next_name_counts_every_head_the_day_consumed():
    assert pr_mod.next_name(["1205-1", "1205-4", "1204-9", "main"], "1205") == "1205-5"
    assert pr_mod.next_name([], "1205") == "1205-1"
