"""Does the code of one commit serve everywhere? (PLAN-license-machines.md LM15). Asked before a migration drops what an older account server still reads (LM14).

    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.served_everywhere --contains <commit> --probe "POST licenses/machines/x/remove" [--probe ...]

EVERY ACCOUNT SERVER IS A TARGET: each region of regions.json (since the product-domain rename one Worker per region serves the edge and the stable channel), each deployable bench, and each Enterprise company in the control databases that is not removed, those of bench included. One line per target; a company shows as its masked key.

A TARGET PASSES when all of this holds:

  1. the version it runs now is known (`wrangler deployments list`: one version with 100% of the traffic);
  2. a deploy record names exactly that version as the one it left running. A record of an earlier or a later deploy says nothing about what runs, so it never counts. Records: `release-records/` in the releases bucket for a region, `.ci/cache/live-deploys/` for bench, the `audit` rows of its control database for a company;
  3. that record's release is a commit git knows, and `--contains` is that commit or an ancestor of it. A plain version is its tag, a branch release the commit in its label;
  4. each `--probe`, sent without a token, answers 401: the route is there and asks who is calling. An older server answers 404.

Anything else fails the target: no record, a record that cannot be read, a version git does not know, a shallow clone, a split rollout, any other status. A deploy through the GitHub workflow leaves its record as an artifact of 3 days only, so its target fails until it is deployed with `release:local`, or the workflow keeps the record.

READS ONLY. Exit 0 when every target passes, 1 when one does not, 2 for a request it cannot start on (a bad argument, a commit git does not know, a control database that does not answer: a list with a hole would read as "everywhere").
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import os
import re
import subprocess
import sys
import urllib.error
from typing import TYPE_CHECKING

from rediacc_ci import gitx, paths, well_known
from rediacc_ci.core import https, regions
from rediacc_ci.core import wrangler as wrangler_cmd
from rediacc_ci.deploy import console_executor, deploy_record, executor_artifacts
from rediacc_ci.enterprise import configs, control_db, names, registry
from rediacc_ci.ops import deploy_bench

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Sequence

SELF = "rediacc_ci.deploy.served_everywhere"
# The Workers and control databases, and the releases bucket.
PROFILES = ("deploy-workers", "r2-artifacts")
API = "/account/api/v1/"
PROBE = re.compile(r"(GET|POST|PUT|DELETE) ([A-Za-z0-9][A-Za-z0-9/_-]*)")
COMMIT = re.compile(r"[0-9a-f]{7,40}")
VERSION = re.compile(r"\d+\.\d+\.\d+")
BRANCH_VERSION = re.compile(r"\d+\.\d+\.\d+-branch\.([0-9a-f]{7,40})")
# `release-records/v<V>/<channel>/[branch-<branch>.<sha8>/]deploy-record-<target>-<region>.json`
RECORD_KEY = re.compile(
    r"release-records/v[^/]+/(?:edge|stable)/(?:branch-(?P<label>[^/]+)/)?deploy-record-[a-z]+-(?P<region>[a-z]+)\.json"
)
BRANCH_LABEL = re.compile(r".+\.([0-9a-f]{7,40})")
COMPANY_RECORDS = "SELECT detail FROM audit WHERE company_id = ? AND action = 'deploy-record'"
REMOVED = "removed"


class UnknownError(Exception):
    """Something this answer rests on could not be read or does not exist; the message says what."""


@dataclasses.dataclass(frozen=True)
class Target:
    name: str
    worker: str
    host: str
    # The commit of the release whose record names this Worker version as the one it left running.
    released: Callable[[str], str]


@dataclasses.dataclass(frozen=True)
class World:
    """Everything outside this module, so that a test needs no network."""

    running: Callable[[str], str]
    list_keys: Callable[[], list[str]]
    read_object: Callable[[str], dict | None]
    bench_record: Callable[[str], dict]
    query: registry.Query
    commit_of: Callable[[str], str | None]
    contains: Callable[[str, str], bool | None]
    status: Callable[[str, str], int]


# ---- what a record says


def release_commit(version: str, label: str | None = None) -> str:
    """What git is asked for: the commit a branch release carries in its label or version, else the version's tag."""
    if label is not None:
        found = BRANCH_LABEL.fullmatch(label)
        if found:
            return found[1]
        raise UnknownError("the branch label %r carries no commit" % label)
    found = BRANCH_VERSION.fullmatch(version)
    if found:
        return found[1]
    if VERSION.fullmatch(version):
        return "refs/tags/v" + version
    raise UnknownError("%r is no release version" % version)


def left_running(record: dict) -> str:
    account = record.get("account")
    return str(account.get("version_after") or "") if isinstance(account, dict) else ""


def from_bucket(world: World, region: str) -> Callable[[str], str]:
    def released(running: str) -> str:
        read = 0
        for key in world.list_keys():
            named = RECORD_KEY.fullmatch(key)
            if not named or named["region"] != region:
                continue
            record = world.read_object(key)
            if record is None:
                raise UnknownError("%s is listed and cannot be read" % key)
            read += 1
            if left_running(record) == running:
                return release_commit(str(record.get("version") or ""), named["label"])
        raise no_record(running, read)

    return released


def from_control(world: World, database: str, company: str) -> Callable[[str], str]:
    def released(running: str) -> str:
        try:
            rows = world.query(database, COMPANY_RECORDS, [company])
        except (OSError, RuntimeError, ValueError, LookupError):
            raise UnknownError("its control database does not answer") from None
        for row in rows:
            try:
                record = json.loads(str(row.get("detail")))
            except ValueError:
                raise UnknownError("a deploy record of this company is not readable") from None
            if left_running(record) == running:
                return release_commit(str(record.get("version") or ""))
        raise no_record(running, len(rows))

    return released


def from_bench(world: World, region: str) -> Callable[[str], str]:
    def released(running: str) -> str:
        record = world.bench_record(region)
        if record.get("version_id") != running:
            raise no_record(running, 1 if record else 0)
        if record.get("dirty") is not False:
            raise UnknownError("bench was deployed from a tree with uncommitted changes")
        return str(record.get("head") or "")

    return released


def no_record(running: str, read: int) -> UnknownError:
    return UnknownError(
        "it runs version %s, and none of its %d deploy record(s) names that one" % (running, read)
    )


# ---- the targets


def targets(world: World) -> list[Target]:
    found = [
        Target(
            "region " + str(row["id"]),
            str(row["workerName"]),
            str(row["domain"]),
            from_bucket(world, str(row["id"])),
        )
        for row in regions.rows()
    ]
    for region in regions.deployable():
        bench = deploy_bench.target(region)
        found.append(
            Target("bench " + region, bench.worker_name, bench.domain, from_bench(world, region))
        )
    for bench_side in (False, True):
        for row in registry.Registry(world.query, bench=bench_side).companies():
            if row.get("state") == REMOVED:
                continue
            company, region = str(row["id"]), str(row["region"])
            found.append(
                Target(
                    "company " + configs.company_key(company),
                    "account-" + str(row["name"]),
                    names.hosts(str(row["name"]), well_known.PRODUCT_DOMAIN)[0],
                    from_control(world, registry.control_database(region, bench_side), company),
                )
            )
    return found


def judge(world: World, target: Target, commit: str, probes: Sequence[tuple[str, str]]) -> str:
    """The release this target serves, as a line for the plan; UnknownError or a refusal says why it does not pass."""
    running = world.running(target.worker)
    asked = target.released(running)
    release = world.commit_of(asked) if asked else None
    if release is None:
        raise UnknownError("git does not know its release %s" % (asked or "(none named)"))
    holds = world.contains(commit, release)
    if holds is None:
        raise UnknownError("git cannot say whether %s contains it" % release[:10])
    if not holds:
        raise UnknownError("its release %s does not contain it" % release[:10])
    for method, path in probes:
        status = world.status(method, "https://%s%s%s" % (target.host, API, path))
        if status != 401:
            raise UnknownError(
                "%s %s answers %s, not 401" % (method, path, status or "nothing at all")
            )
    return "version %s, release %s" % (running, release[:10])


def run(
    world: World,
    commit: str,
    probes: Sequence[tuple[str, str]],
    say: Callable[[str], None] = print,
) -> int:
    known = world.commit_of(commit)
    if known is None:
        say("git does not know the commit %s" % commit)
        return 2
    try:
        found = targets(world)
    except registry.RegistryUnreachableError as exc:
        say("the list of companies is not complete: %s" % ", ".join(exc.regions))
        return 2
    failed = 0
    for target in found:
        try:
            line = "ok   %s: %s" % (target.name, judge(world, target, known, probes))
        except UnknownError as exc:
            failed += 1
            line = "FAIL %s: %s" % (target.name, exc)
        say(line)
    say("%d of %d account servers serve %s" % (len(found) - failed, len(found), known[:10]))
    return 1 if failed else 0


# ---- the live world


def _running(worker: str) -> str:
    argv = [*wrangler_cmd.ARGV, "deployments", "list", "--json", "--name", worker]
    cwd = paths.repo_root().joinpath(*deploy_record.ACCOUNT_SUBDIR)
    status, out, _err = deploy_record._capture(argv, cwd)
    parsed, version = deploy_record.parse_deployed_version(out) if status == 0 else (False, None)
    if not parsed or version is None:
        # wrangler's own text names the Worker, and so a company.
        raise UnknownError("the version it runs is not known (wrangler exit %d)" % status)
    return version


def _list_keys() -> list[str]:
    done = executor_artifacts._aws(
        ["list-objects-v2", "--prefix", deploy_record.RECORD_PREFIX, "--output", "json"]
    )
    if done.returncode != 0:
        raise UnknownError("the deploy records cannot be listed (aws exit %d)" % done.returncode)
    text = done.stdout.decode()
    listed = json.loads(text).get("Contents") if text.strip() else None
    return sorted(str(entry["Key"]) for entry in listed or [])


def _read_object(key: str) -> dict | None:
    try:
        return deploy_record.read_json_object(key)
    except deploy_record.RecordError as exc:
        raise UnknownError(str(exc)) from None


def _bench_record(region: str) -> dict:
    root = deploy_bench.record_home(paths.repo_root())
    path = root.joinpath(*deploy_bench.target(region).record_rel)
    try:
        record = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise UnknownError("its deploy record %s cannot be read" % path.name) from None
    return record if isinstance(record, dict) else {}


def _commit_of(name: str) -> str | None:
    done = gitx.git(
        ["rev-parse", "--verify", "--quiet", name + "^{commit}"], root=paths.repo_root()
    )
    return done.stdout.strip() if done.returncode == 0 else None


def _status(method: str, url: str) -> int:
    """The status of a request without a token; 0 when nothing answers."""
    request = https.build_request(url, method=method, data=b"{}" if method != "GET" else None)
    request.add_header("content-type", "application/json")
    try:
        with https.urlopen(request, timeout=30) as answer:
            return int(answer.status)
    except urllib.error.HTTPError as exc:
        return exc.code
    except OSError:
        return 0


def live() -> World:
    return World(
        _running,
        _list_keys,
        _read_object,
        _bench_record,
        control_db.transport(),
        _commit_of,
        lambda old, new: gitx.is_ancestor(old, new, root=paths.repo_root()),
        _status,
    )


def _reexec(argv: Sequence[str]) -> int | None:
    bound = (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",")
    if all(profile in bound for profile in PROFILES):
        return None
    wanted = [word for profile in PROFILES for word in ("--profile", profile)]
    exe = sys.executable
    wrapped = [exe, "-m", "rediacc_ci.core.bws_env", "exec", *wanted, "--"]
    return subprocess.run(
        [*wrapped, exe, "-m", SELF, *argv], env=console_executor.package_env(), check=False
    ).returncode


def _probe(value: str) -> tuple[str, str]:
    found = PROBE.fullmatch(value)
    if not found:
        raise argparse.ArgumentTypeError("%r is not `METHOD path`" % value)
    return found[1], found[2]


def _commit(value: str) -> str:
    if not COMMIT.fullmatch(value):
        raise argparse.ArgumentTypeError("%r is not a commit id" % value)
    return value


def main(
    argv: Iterable[str] | None = None,
    world: Callable[[], World] = live,
    reexec: Callable[[Sequence[str]], int | None] = _reexec,
) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    parser = argparse.ArgumentParser(prog=SELF, description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("--contains", required=True, type=_commit, metavar="COMMIT")
    parser.add_argument("--probe", required=True, type=_probe, action="append")
    opts = parser.parse_args(args)
    code = reexec(args)
    return run(world(), opts.contains, opts.probe) if code is None else code


if __name__ == "__main__":
    sys.exit(main())
