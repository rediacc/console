"""rediacc_ci.deploy.served_everywhere against a small world of account servers: it says "everywhere" only when every one of them is proven, and names the one that is not."""

from __future__ import annotations

import dataclasses
import json
import sqlite3

import pytest

from rediacc_ci import well_known
from rediacc_ci.core import regions
from rediacc_ci.deploy import served_everywhere as se
from rediacc_ci.enterprise import configs, registry

OLD, NEW, BRANCH = "a" * 40, "b" * 40, "c" * 40
PROBES = [("POST", "licenses/machines/x/remove")]
COMPANY, GONE, FAKE = "c0000001", "c0000002", "c0000003"
KEY = "release-records/v%s/%s/%sdeploy-record-%s-%s.json"


def record(version: str, running: str) -> dict:
    return {"version": version, "account": {"version_after": running}}


class Everywhere:
    """Every server runs the release of NEW, in each of the ways a release is recorded."""

    def __init__(self) -> None:
        self.commits = {"refs/tags/v4.0.1": OLD, "refs/tags/v4.1.0": NEW, "c" * 8: BRANCH}
        self.commits |= {OLD: OLD, NEW: NEW, BRANCH: BRANCH, NEW[:10]: NEW}
        self.history: dict[tuple[str, str], bool | None] = {(NEW, NEW): True, (NEW, BRANCH): True}
        self.live: dict[str, str] = {}
        self.objects: dict[str, dict] = {}
        self.bench: dict[str, dict] = {}
        self.answers: dict[str, int] = {}
        self.asked: list[tuple[str, str]] = []
        self.dead: set[str] = set()
        self.companies = {"control-eu": [(COMPANY, "acme", "active"), (GONE, "gone", "removed")]}
        self.companies["control-bench-eu"] = [(FAKE, "fake", "active")]
        self.audit = {
            COMPANY: [record("4.0.1", "c1-old"), record("4.1.0", "c1-now")],
            FAKE: [record("4.1.0-branch." + "c" * 8, "c3-now")],
        }
        self.live |= {"account-acme": "c1-now", "account-fake": "c3-now"}
        for row in regions.rows():
            region = row["id"]
            self.live[row["workerName"]] = region + "-now"
            self.objects[KEY % ("4.0.1", "stable", "", "stable", region)] = record(
                "4.0.1", region + "-old"
            )
            self.objects[KEY % ("4.1.0", "edge", "", "stable", region)] = record(
                "4.1.0", region + "-now"
            )
        for region in regions.deployable():
            worker = next(r for r in regions.rows() if r["id"] == region)["bench"]["workerName"]
            self.live[worker] = "bench-" + region
            self.bench[region] = {"version_id": "bench-" + region, "head": NEW, "dirty": False}

    def running(self, worker: str) -> str:
        if worker not in self.live:
            raise se.UnknownError("the version it runs is not known (wrangler exit 1)")
        return self.live[worker]

    def query(self, database: str, sql: str, params: list) -> list[dict]:
        if database in self.dead:
            raise RuntimeError("no answer")
        if sql == se.COMPANY_RECORDS:
            return [{"detail": json.dumps(row)} for row in self.audit[params[0]]]
        region = database.rsplit("-", 1)[-1]
        rows = self.companies.get(database, [])
        return [
            {"id": i, "name": n, "region": region, "state": s, "unlisted": 0} for i, n, s in rows
        ]

    def status(self, method: str, url: str) -> int:
        self.asked.append((method, url))
        return self.answers.get(url.split("/")[2], 401)

    def world(self) -> se.World:
        return se.World(
            self.running,
            lambda: sorted(self.objects),
            self.objects.get,
            lambda region: self.bench[region],
            self.query,
            self.commits.get,
            lambda old, new: self.history.get((old, new), False),
            self.status,
        )

    def judge(self) -> tuple[int, list[str]]:
        said: list[str] = []
        return se.run(self.world(), NEW[:10], PROBES, said.append), said


@pytest.fixture
def every() -> Everywhere:
    return Everywhere()


def fails(every: Everywhere, target: str, says: str) -> None:
    code, said = every.judge()
    bad = [line for line in said if line.startswith("FAIL")]
    assert (code, len(bad)) == (1, 1), said
    assert bad[0].startswith("FAIL %s: " % target)
    assert says in bad[0]


def test_every_region_bench_and_company_is_a_target_and_all_pass(every: Everywhere) -> None:
    code, said = every.judge()
    wanted = ["region " + r["id"] for r in regions.rows()]
    wanted += ["bench " + r for r in regions.deployable()]
    wanted += ["company " + configs.company_key(c) for c in (COMPANY, FAKE)]
    assert code == 0
    assert [line.split(": ")[0] for line in said[:-1]] == ["ok   " + name for name in wanted]
    assert said[-1] == "%d of %d account servers serve %s" % (len(wanted), len(wanted), NEW[:10])
    url = "https://acme.%s/account/api/v1/licenses/machines/x/remove" % well_known.PRODUCT_DOMAIN
    assert ("POST", url) in every.asked
    assert len(every.asked) == len(wanted)


def test_no_company_is_named(every: Everywhere) -> None:
    every.live.pop("account-acme")
    every.audit[FAKE] = []
    code, said = every.judge()
    assert code == 1
    assert not [line for line in said if "acme" in line or "fake" in line]


def test_a_region_on_an_older_release_fails(every: Everywhere) -> None:
    every.live["account-us"] = "us-old"
    fails(every, "region us", "release aaaaaaaaaa does not contain it")


def test_a_version_no_record_names_fails(every: Everywhere) -> None:
    """A deploy that kept no record, a rollback, or a change after the deploy: the newest record is then about something else."""
    every.live["account-eu"] = "eu-by-hand"
    fails(every, "region eu", "none of its 2 deploy record(s) names that one")


def test_the_record_of_another_region_does_not_count(every: Everywhere) -> None:
    every.live["account-us"] = "eu-now"
    fails(every, "region us", "none of its 2")


def test_a_record_that_is_listed_and_cannot_be_read_fails(every: Everywhere) -> None:
    every.objects[KEY % ("4.0.0", "edge", "", "stable", "eu")] = None  # type: ignore[assignment]
    fails(every, "region eu", "cannot be read")


def test_a_branch_release_is_the_commit_in_its_label_not_the_tag_of_its_version(
    every: Everywhere,
) -> None:
    del every.objects[KEY % ("4.1.0", "edge", "", "stable", "eu")]
    label = "branch-1121-1.%s/" % ("c" * 8)
    every.objects[KEY % ("4.0.1", "edge", label, "stable", "eu")] = record("4.0.1", "eu-now")
    assert every.judge()[0] == 0
    every.history[NEW, BRANCH] = False
    code, said = every.judge()
    assert code == 1
    assert [line for line in said if line.startswith("FAIL region eu: its release cccccccccc")]


@pytest.mark.parametrize("version", ["4.2.0", "", "latest", "4.1", "4.1.0-branch.xyz"])
def test_a_version_git_does_not_know_fails(every: Everywhere, version: str) -> None:
    every.objects[KEY % ("4.1.0", "edge", "", "stable", "eu")] = record(version, "eu-now")
    assert every.judge()[0] == 1


def test_a_history_git_cannot_answer_for_is_not_a_yes(every: Everywhere) -> None:
    every.history[NEW, BRANCH] = None
    fails(every, "company " + configs.company_key(FAKE), "git cannot say")


@pytest.mark.parametrize("status", [404, 200, 403, 500, 0])
def test_a_probe_that_is_not_refused_for_its_missing_token_fails(
    every: Everywhere, status: int
) -> None:
    every.answers["asia." + well_known.PRODUCT_DOMAIN] = status
    fails(every, "region asia", "not 401")


def test_a_bench_deployed_from_a_dirty_tree_fails(every: Everywhere) -> None:
    every.bench["eu"]["dirty"] = True
    fails(every, "bench eu", "uncommitted changes")


def test_a_bench_record_of_another_deploy_fails(every: Everywhere) -> None:
    every.bench["eu"]["version_id"] = "earlier"
    fails(every, "bench eu", "names that one")


def test_a_control_database_that_does_not_answer_is_no_answer_at_all(every: Everywhere) -> None:
    every.dead = {"control-us"}
    code, said = every.judge()
    assert code == 2
    assert said == ["the list of companies is not complete: us"]


def test_a_company_not_finished_is_a_target_too(every: Everywhere) -> None:
    every.companies["control-us"] = [("c0000004", "half", "onboarding")]
    fails(every, "company " + configs.company_key("c0000004"), "not known")


def test_a_commit_git_does_not_know_is_refused(every: Everywhere) -> None:
    said: list[str] = []
    assert se.run(every.world(), "d" * 40, PROBES, said.append) == 2


@pytest.mark.parametrize(
    "args",
    [
        ["--contains", NEW],
        ["--probe", "POST x"],
        ["--contains", "HEAD", "--probe", "POST x"],
        ["--contains", NEW, "--probe", "POST ../x"],
        ["--contains", NEW, "--probe", "x"],
        ["--contains", NEW, "--probe", "PATCH x"],
    ],
)
def test_bad_arguments_are_refused_before_a_secret_is_asked_for(args: list[str]) -> None:
    with pytest.raises(SystemExit) as refused:
        se.main(args, reexec=lambda _argv: pytest.fail("asked for secrets"))
    assert refused.value.code == 2


def test_the_query_fits_the_control_database() -> None:
    db = sqlite3.connect(":memory:")
    db.executescript(registry.migration_sql())
    assert db.execute(se.COMPANY_RECORDS, ["c1"]).fetchall() == []
    assert dataclasses.is_dataclass(se.World)
