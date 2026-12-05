"""ops-auto-merge.yml's judge (merge groups MG8, design D5), driven with a fake gh and a fake git.

Every refusing branch has a control: the same fixture with the one defect removed reaches the auto-merge, so a refusal test can never pass because the judge refuses everything. Every argv gh is handed is recorded, so the ban on `gh pr merge` (the App is a bypass actor, and that verb merges a CLEAN PR at once) is asserted over every scenario, not only the green one.
"""

from __future__ import annotations

import json
import pathlib

import pytest

from rediacc_ci import paths
from rediacc_ci.ci import auto_merge as am
from rediacc_ci.core import ghx

REPO = "rediacc/console"
HEAD = "a" * 40
NODE = "PR_kwDOnode"
LINKS = {"private/renet": "c" * 40, "private/account": "d" * 40}
GITMODULES = "submodule.private/renet.path private/renet\nsubmodule.private/renet.url https://github.com/rediacc/renet.git\nsubmodule.private/account.path private/account\nsubmodule.private/account.url https://github.com/rediacc/account.git"
GREEN_ROLLUP = [
    {
        "__typename": "CheckRun",
        "name": "CI Complete",
        "status": "COMPLETED",
        "conclusion": "SUCCESS",
    },
    {
        "__typename": "CheckRun",
        "name": "Review Complete",
        "status": "COMPLETED",
        "conclusion": "SUCCESS",
    },
    {"__typename": "StatusContext", "context": "VM Receipt", "state": "SUCCESS"},
]
ENABLED = {
    "data": {
        "enablePullRequestAutoMerge": {
            "pullRequest": {
                "number": 7,
                "autoMergeRequest": {"enabledAt": "x", "mergeMethod": "REBASE"},
            }
        }
    }
}


def pr_row(number=7, draft=False, head="1205-1", sha=HEAD):
    return {"number": number, "isDraft": draft, "headRefName": head, "headRefOid": sha}


class World:
    """The fake GitHub and the fake git checkout: every gh argv in `calls`, every write in `writes`, in order."""

    def __init__(
        self,
        *,
        prs=None,
        rollup=None,
        behind=False,
        compare=None,
        fetch_rc=0,
        list_rc=0,
        ff_rc=0,
        enable_answer=None,
        view_extra=None,
    ):
        self.prs = [pr_row()] if prs is None else prs
        self.rollup = GREEN_ROLLUP if rollup is None else rollup
        self.behind = behind
        self.compare = {"rediacc/renet": "ahead", "rediacc/account": "identical", **(compare or {})}
        self.fetch_rc, self.list_rc, self.ff_rc = fetch_rc, list_rc, ff_rc
        self.enable_answer = ENABLED if enable_answer is None else enable_answer
        self.view_extra = view_extra or {}
        self.writes: list[tuple[str, ...]] = []
        self.calls: list[list[str]] = []
        self.status_envs: list[object] = []

    def gh(self, args, env=None):
        self.calls.append(list(args))

        def ok(out):
            return ghx.GhResult(
                ["gh", *args], 0, out if isinstance(out, str) else json.dumps(out), ""
            )

        def bad(text="HTTP 422"):
            return ghx.GhResult(["gh", *args], 1, "", text)

        if args[:2] == ["pr", "list"]:
            return ok(self.prs) if self.list_rc == 0 else bad("HTTP 401 Bad credentials")
        if args[:2] == ["pr", "view"]:
            return ok(
                {
                    "id": NODE,
                    "statusCheckRollup": self.rollup,
                    "headRefOid": HEAD,
                    "isDraft": False,
                    "state": "OPEN",
                    **self.view_extra,
                }
            )
        if args[:2] == ["api", "graphql"]:
            self.writes.append(
                ("enable", dict(a.split("=", 1) for a in args if a.startswith("id="))["id"])
            )
            return ok(self.enable_answer)
        if args[0] == "api" and "/compare/" in args[-1]:
            slug = args[-1].split("repos/")[1].split("/compare/")[0]
            return ok({"status": self.compare[slug]})
        if args[0] == "api" and "/git/refs/heads/main" in " ".join(args):
            self.writes.append(
                ("ff", next(a for a in args if a.startswith("repos/")).split("/git/")[0][6:])
            )
            return ok("{}") if self.ff_rc == 0 else bad()
        if args[0] == "api" and any(a.startswith("repos/%s/statuses/" % REPO) for a in args):
            fields = dict(a.split("=", 1) for a in args if "=" in a)
            self.writes.append(("status", fields["state"], fields["description"]))
            self.status_envs.append(env)
            return ok("{}")
        raise AssertionError("unexpected gh call %r" % (args,))

    def git(self, args):
        if args[0] == "fetch":
            return self.fetch_rc, ""
        if args[:2] == ["merge-base", "--is-ancestor"]:
            return (1 if self.behind else 0), ""
        if args[0] == "ls-tree":
            return 0, "".join("160000 commit %s\t%s\0" % (sha, path) for path, sha in LINKS.items())
        if args[0] == "config":
            return 0, GITMODULES
        raise AssertionError("unexpected git call %r" % (args,))


def write_config(tmp_path, auto_merge):
    (tmp_path / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    (tmp_path / ".ci" / "config" / "merge-loop.json").write_text(
        json.dumps({"auto_merge": auto_merge, "promote_draft": False}), encoding="utf-8"
    )


def run(world, tmp_path, *, auto_merge=True, env=None):
    write_config(tmp_path, auto_merge)
    return am.run(
        tmp_path, gh=world.gh, git=world.git, env={"GITHUB_REPOSITORY": REPO, **(env or {})}
    )


def kinds(world):
    return [w[0] for w in world.writes]


def with_check(name, **fields):
    return [r for r in GREEN_ROLLUP if (r.get("name") or r.get("context")) != name] + [
        {"__typename": "CheckRun", "name": name, "status": "COMPLETED", **fields}
    ]


# ---- the switch: the status always, the moves only when on -----------------------


def test_config_off_posts_the_status_and_moves_nothing(tmp_path, capfd):
    world = World()
    assert run(world, tmp_path, auto_merge=False) == 0
    assert world.writes == [
        (
            "status",
            "success",
            "auto_merge off: 1 of 2 gitlink(s) not on submodule main yet, moved by hand",
        )
    ]
    assert "auto_merge is false" in capfd.readouterr().err


def test_config_off_still_refuses_a_diverged_submodule(tmp_path):
    world = World(compare={"rediacc/account": "diverged"})
    assert run(world, tmp_path, auto_merge=False) == 1
    assert kinds(world) == ["status"]
    assert world.writes[0][1] == "failure"


def test_config_off_still_posts_pending_when_behind(tmp_path):
    world = World(behind=True)
    assert run(world, tmp_path, auto_merge=False) == 0
    assert world.writes == [("status", "pending", "rebase onto main")]


def test_control_config_on_reaches_the_auto_merge(tmp_path):
    world = World()
    assert run(world, tmp_path) == 0
    assert "enable" in kinds(world)
    assert "ff" in kinds(world)


def test_a_missing_config_refuses_by_name(tmp_path, capfd):
    world = World()
    rc = am.run(tmp_path, gh=world.gh, git=world.git, env={"GITHUB_REPOSITORY": REPO})
    assert rc == 1
    assert world.writes == []
    assert "merge-loop.json" in capfd.readouterr().err


@pytest.mark.parametrize("text", ["{", '{"auto_merge": "yes"}', "[]"])
def test_an_unreadable_config_refuses_by_name(tmp_path, capfd, text):
    (tmp_path / ".ci" / "config").mkdir(parents=True)
    (tmp_path / ".ci" / "config" / "merge-loop.json").write_text(text, encoding="utf-8")
    world = World()
    assert am.run(tmp_path, gh=world.gh, git=world.git, env={"GITHUB_REPOSITORY": REPO}) == 1
    assert world.writes == []
    assert "merge-loop.json" in capfd.readouterr().err


# ---- which PR ------------------------------------------------------------------


def test_a_draft_is_skipped(tmp_path, capfd):
    world = World(prs=[pr_row(draft=True)])
    assert run(world, tmp_path) == 0
    assert world.writes == []
    assert "no non-draft" in capfd.readouterr().err


def test_a_branch_off_the_mmdd_shape_is_not_the_console_pr(tmp_path):
    world = World(prs=[pr_row(head="feature-x")])
    assert run(world, tmp_path) == 0
    assert world.writes == []


def test_two_non_draft_prs_refuse(tmp_path, capfd):
    world = World(prs=[pr_row(7, head="1205-1"), pr_row(8, head="1205-2")])
    assert run(world, tmp_path) == 1
    assert world.writes == []
    assert "#7" in capfd.readouterr().err


def test_control_a_draft_beside_the_ready_pr_is_ignored(tmp_path):
    world = World(prs=[pr_row(7, head="1205-1"), pr_row(8, draft=True, head="1205-2")])
    assert run(world, tmp_path) == 0
    assert ("enable", NODE) in world.writes


def test_gh_failing_to_list_is_a_failure_not_an_empty_answer(tmp_path, capfd):
    world = World(list_rc=1)
    assert run(world, tmp_path) == 1
    assert "Bad credentials" in capfd.readouterr().err


# ---- required checks -----------------------------------------------------------


def test_a_red_required_check_is_skipped(tmp_path, capfd):
    world = World(rollup=with_check("CI Complete", conclusion="FAILURE"))
    assert run(world, tmp_path) == 0
    assert world.writes == [("status", "pending", "waits on red: CI Complete")]
    assert "CI Complete is red at %s, so it is not merged" % HEAD[:12] in capfd.readouterr().err


def test_a_red_vm_receipt_status_is_skipped(tmp_path, capfd):
    rollup = [r for r in GREEN_ROLLUP if r.get("context") != "VM Receipt"] + [
        {"__typename": "StatusContext", "context": "VM Receipt", "state": "FAILURE"}
    ]
    world = World(rollup=rollup)
    assert run(world, tmp_path) == 0
    assert kinds(world) == ["status"]
    assert world.writes[0][1] == "pending"
    assert "VM Receipt is red at %s, so it is not merged" % HEAD[:12] in capfd.readouterr().err


def test_a_missing_required_check_waits(tmp_path, capfd):
    world = World(rollup=[r for r in GREEN_ROLLUP if r.get("name") != "Review Complete"])
    assert run(world, tmp_path) == 0
    assert world.writes == [("status", "pending", "waits: Review Complete is absent")]
    assert "Review Complete is absent" in capfd.readouterr().err


def test_a_pending_required_check_waits(tmp_path):
    rollup = [r for r in GREEN_ROLLUP if r.get("name") != "CI Complete"] + [
        {
            "__typename": "CheckRun",
            "name": "CI Complete",
            "status": "IN_PROGRESS",
            "conclusion": None,
        }
    ]
    world = World(rollup=rollup)
    assert run(world, tmp_path) == 0
    assert world.writes == [("status", "pending", "waits: CI Complete is pending")]


def test_a_skipped_required_check_is_not_green(tmp_path):
    world = World(rollup=with_check("CI Complete", conclusion="SKIPPED"))
    assert run(world, tmp_path) == 0
    assert kinds(world) == ["status"]


# ---- behind main -----------------------------------------------------------------


def test_a_behind_head_posts_pending_and_does_not_merge(tmp_path):
    world = World(behind=True)
    assert run(world, tmp_path) == 0
    assert world.writes == [("status", "pending", "rebase onto main")]


def test_a_fetch_that_fails_refuses_by_name(tmp_path, capfd):
    world = World(fetch_rc=128)
    assert run(world, tmp_path) == 1
    assert world.writes == []
    assert "fetch" in capfd.readouterr().err


# ---- submodules ------------------------------------------------------------------


def test_a_non_fast_forward_submodule_is_refused_with_no_merge(tmp_path, capfd):
    world = World(compare={"rediacc/account": "diverged"})
    assert run(world, tmp_path) == 1
    assert world.writes[0][0] == "status"
    assert world.writes[0][1] == "failure"
    assert "private/account" in world.writes[0][2]
    # RefusedError before any submodule moved: no ff, no auto-merge.
    assert kinds(world) == ["status"]
    assert "private/account" in capfd.readouterr().err


def test_a_failed_fast_forward_fails_the_status_and_does_not_merge(tmp_path):
    world = World(ff_rc=1)
    assert run(world, tmp_path) == 1
    assert kinds(world) == ["ff", "status"]
    assert world.writes[-1][1] == "failure"


def test_a_submodule_main_already_holding_the_gitlink_is_not_moved(tmp_path):
    world = World(compare={"rediacc/renet": "behind", "rediacc/account": "identical"})
    assert run(world, tmp_path) == 0
    assert kinds(world) == ["enable", "status"]


def test_the_green_path_runs_ff_then_auto_merge_then_status(tmp_path):
    world = World(compare={"rediacc/renet": "ahead", "rediacc/account": "ahead"})
    assert run(world, tmp_path) == 0
    # Auto-merge is enabled while the required status is still unposted, so the PR is not CLEAN and GitHub accepts it.
    assert world.writes == [
        ("ff", "rediacc/account"),
        ("ff", "rediacc/renet"),
        ("enable", NODE),
        ("status", "success", "2 submodule main(s) fast-forwarded to the head gitlinks"),
    ]


def test_a_graphql_error_in_an_exit_zero_body_refuses_and_still_posts_the_status(tmp_path, capfd):
    world = World(enable_answer={"errors": [{"message": "Pull request is in clean status"}]})
    assert run(world, tmp_path) == 1
    assert kinds(world) == ["ff", "enable", "status"]
    assert "clean status" in capfd.readouterr().err


def test_an_answer_without_an_auto_merge_request_refuses(tmp_path):
    world = World(
        enable_answer={
            "data": {
                "enablePullRequestAutoMerge": {
                    "pullRequest": {"number": 7, "autoMergeRequest": None}
                }
            }
        }
    )
    assert run(world, tmp_path) == 1


def test_the_status_is_posted_with_the_status_token(tmp_path):
    world = World()
    assert run(world, tmp_path, env={"STATUS_TOKEN": "ghs_status"}) == 0
    assert world.status_envs
    assert all(isinstance(e, dict) and e["GH_TOKEN"] == "ghs_status" for e in world.status_envs)


def test_control_without_a_status_token_gh_keeps_its_own(tmp_path):
    world = World()
    assert run(world, tmp_path) == 0
    assert world.status_envs == [None]


# ---- never `gh pr merge` -------------------------------------------------------------

SCENARIOS = [
    {},
    {"compare": {"rediacc/renet": "ahead", "rediacc/account": "ahead"}},
    {"compare": {"rediacc/renet": "behind"}},
    {"enable_answer": {"errors": [{"message": "Pull request is in clean status"}]}},
    {"rollup": with_check("CI Complete", conclusion="FAILURE")},
    {"behind": True},
    {"compare": {"rediacc/account": "diverged"}},
    {"ff_rc": 1},
]


@pytest.mark.parametrize("auto_merge", [True, False])
@pytest.mark.parametrize("scenario", SCENARIOS)
def test_no_gh_pr_merge_argv_is_ever_built(tmp_path, scenario, auto_merge):
    world = World(**scenario)
    run(world, tmp_path, auto_merge=auto_merge)
    assert world.calls
    assert not [c for c in world.calls if c[:2] == ["pr", "merge"] or "merge" in c[:2]]


def test_the_module_source_names_no_pr_merge_verb():
    source = pathlib.Path(am.__file__).read_text(encoding="utf-8")
    assert '"pr", "merge"' not in source
    assert "'pr', 'merge'" not in source


def test_the_local_enable_verb_runs_the_same_mutation():
    world = World()
    assert am.cmd_enable("7", gh=world.gh) == 0
    assert world.writes == [("enable", NODE)]
    assert not [c for c in world.calls if c[:2] == ["pr", "merge"]]


def test_the_local_enable_verb_refuses_a_draft():
    world = World(view_extra={"isDraft": True})
    assert am.cmd_enable("7", gh=world.gh) == 1
    assert world.writes == []


def test_the_local_enable_verb_refuses_a_non_number():
    assert am.cmd_enable("seven", gh=World().gh) == 2


def test_slug_reads_https_ssh_and_relative_urls():
    assert am.slug("https://github.com/rediacc/renet.git", REPO) == "rediacc/renet"
    assert am.slug("git@github.com:rediacc/elite.git", REPO) == "rediacc/elite"
    assert am.slug("../account.git", REPO) == "rediacc/account"
    assert am.slug("https://example.com/x/y.git", REPO) is None


# ---- --enabled (promote's token gate) -------------------------------------------------


@pytest.mark.parametrize(("value", "line"), [(False, "on=false\n"), (True, "on=true\n")])
def test_enabled_writes_the_flag_to_the_step_output(tmp_path, value, line):
    write_config(tmp_path, value)
    out = tmp_path / "out"
    assert am.cmd_enabled(tmp_path, "auto_merge", env={"GITHUB_OUTPUT": str(out)}) == 0
    assert out.read_text(encoding="utf-8") == line


def test_enabled_refuses_an_unreadable_config_rather_than_reading_off(tmp_path):
    out = tmp_path / "out"
    assert am.cmd_enabled(tmp_path, "auto_merge", env={"GITHUB_OUTPUT": str(out)}) == 1
    assert not out.exists()


def test_enabled_refuses_an_unknown_flag(tmp_path):
    assert am.cmd_enabled(tmp_path, "merge_everything", env={}) == 2


def test_the_committed_config_ships_both_loops_off():
    data = json.loads((paths.repo_root() / am.CONFIG_REL).read_text(encoding="utf-8"))
    assert data == {"auto_merge": False, "promote_draft": False}
