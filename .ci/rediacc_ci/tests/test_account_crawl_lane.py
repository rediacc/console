"""The crawl legs of test-account-e2e run every local crawl and every test of the session judge, each in one leg, and the shard legs run none of them."""

import json
import re
import shutil
import subprocess

import yaml

from rediacc_ci import paths

SPEC = paths.repo_root() / "private/account/e2e/tests/30-crawl/30-01-crawl.test.ts"
SHARDS = paths.repo_root() / ".ci/config/shards/test-account-e2e.json"
WORKFLOW = paths.repo_root() / ".github/workflows/ct-tests.yml"


def local_titles(spec: str) -> list[str]:
    """The titles of the local crawls (one per role of the spec's loop) and of the session judge's tests."""
    loop = re.search(r"for \(const role of \[([^\]]*)\] as const\)", spec)
    assert loop, "the crawl spec no longer loops over its roles"
    crawls = ["Portal crawl local: %s @crawl" % r for r in re.findall(r"'([^']+)'", loop.group(1))]
    judge = spec[spec.index("test.describe('Crawl session judge'") :]
    judge = judge[: judge.index("test.describe('Portal crawl'")]
    judged = [
        "Crawl session judge %s" % t for t in re.findall(r"^  test\('([^']+)'", judge, re.MULTILINE)
    ]
    return crawls + judged


def uncovered(titles: list[str], filters: list[str]) -> list[str]:
    """Every title that is not matched by exactly one leg's filter."""
    return [t for t in titles if sum(bool(re.search(f, t)) for f in filters) != 1]


def test_each_crawl_test_runs_in_exactly_one_leg():
    job = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]["test-account-e2e"]
    filters = [leg["titles"] for leg in job["strategy"]["matrix"]["include"]]
    titles = local_titles(SPEC.read_text(encoding="utf-8"))
    assert len(titles) > len(filters)
    assert uncovered(titles, filters) == []


def test_control_a_role_without_a_leg_and_a_title_in_two_legs_are_named():
    filters = ["local: admin", "admin"]
    assert uncovered(["local: admin", "local: guest"], filters) == ["local: admin", "local: guest"]
    assert uncovered(["local: admin"], filters[:1]) == []


def test_no_shard_leg_runs_the_crawl_spec():
    """The shard file is made by unit-enumerators.ts, which leaves the spec out; in both places each crawl would run twice."""
    ids = [
        unit
        for leg in json.loads(SHARDS.read_text(encoding="utf-8"))["legs"]
        for unit in leg["ids"]
    ]
    assert "account-e2e:30-crawl/30-00-controls.test.ts" in ids, (
        "the shard file names its specs another way"
    )
    assert "account-e2e:30-crawl/%s" % SPEC.name not in ids


def test_greenlight_asks_for_every_leg_of_the_job():
    """greenlight.cjs may skip the suite only when every leg was green, so a leg that its list does not name could be red."""
    job = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]["test-account-e2e"]
    matrix = job["strategy"]["matrix"]
    legs = [str(leg) for leg in (*matrix["shard"], *(i["shard"] for i in matrix["include"]))]
    place = "${{ matrix.shard }}"
    assert place in job["name"]
    node = shutil.which("node")
    assert node, "node is needed to read greenlight.cjs"
    module = paths.repo_root() / ".ci/scripts/ci/greenlight.cjs"
    done = subprocess.run(
        [
            node,
            "-e",
            "console.log(JSON.stringify(require(process.argv[1]).CLOSURES.account_e2e.jobNames))",
            str(module),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    assert sorted(json.loads(done.stdout)) == sorted(
        job["name"].replace(place, leg) for leg in legs
    )
