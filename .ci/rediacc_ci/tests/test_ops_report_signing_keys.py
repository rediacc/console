"""The report signing pair (FR12) reaches every account Worker: both deploy paths push it, each region from its own store entry, and the prune verb never lists it as an extra."""

from __future__ import annotations

import json
import re

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import set_account_worker_secrets as pusher
from rediacc_ci.ops import deploy_bench
from rediacc_ci.ops import prune_worker_secrets as prune
from rediacc_ci.tests import test_ops_deploy_bench as bench_helper

NAMES = ("REPORT_ED25519_PRIVATE_KEY", "REPORT_ED25519_PUBLIC_KEY")
REGIONS = ("EU", "US", "ASIA")


def _consumer(profile: str) -> dict:
    path = paths.repo_root() / ".ci" / "config" / "secret-supply.json"
    return json.loads(path.read_text(encoding="utf-8"))["consumers"][profile]


@pytest.mark.parametrize("suffix", REGIONS)
def test_each_region_pushes_its_own_report_pair(suffix: str) -> None:
    env = {"TARGET": "edge", "SUFFIX": suffix, "BACKUP_BUCKET_EDGE": "b"}
    for region in REGIONS:
        for name in NAMES:
            env["%s_%s" % (name, region)] = "%s-of-%s" % (name, region)
    values = pusher.resolve(env)
    assert values["report_private"] == "REPORT_ED25519_PRIVATE_KEY-of-%s" % suffix
    assert values["report_public"] == "REPORT_ED25519_PUBLIC_KEY-of-%s" % suffix


def test_the_pusher_lists_and_requires_both_names() -> None:
    assert set(NAMES) <= {key for key, _v, _s in pusher.KEYS}
    assert set(NAMES) <= set(pusher.REQUIRED_NONEMPTY)


@pytest.mark.parametrize("suffix", REGIONS)
def test_read_env_reads_the_suffixed_names(monkeypatch: pytest.MonkeyPatch, suffix: str) -> None:
    monkeypatch.setenv("SUFFIX", suffix)
    for name in NAMES:
        monkeypatch.setenv("%s_%s" % (name, suffix), "v")
    env = pusher.read_env()
    assert all(env["%s_%s" % (name, suffix)] == "v" for name in NAMES)


@pytest.mark.parametrize("region", ["eu", "us", "asia"])
def test_the_account_profile_binds_the_regions_entries(region: str) -> None:
    bound = _consumer("account-secrets-%s" % region)["required"]
    for name in NAMES:
        assert "%s_%s" % (name, region.upper()) in bound


@pytest.mark.parametrize("region", ["eu", "us", "asia"])
def test_the_bench_profile_binds_the_bench_entries(region: str) -> None:
    block = _consumer("deploy-bench-%s" % region)
    bound = [*block["required"], *block["optional"]]
    for name in NAMES:
        assert "%s_BENCH > %s" % (name, name) in bound


def test_the_bench_payload_carries_both_names(monkeypatch: pytest.MonkeyPatch) -> None:
    bench_helper._bench_env(
        monkeypatch, REPORT_ED25519_PRIVATE_KEY="priv", REPORT_ED25519_PUBLIC_KEY="pub"
    )
    payload = deploy_bench.secrets_payload()
    assert payload["REPORT_ED25519_PRIVATE_KEY"] == "priv"
    assert payload["REPORT_ED25519_PUBLIC_KEY"] == "pub"


def test_the_bench_payload_refuses_an_empty_pair(monkeypatch: pytest.MonkeyPatch) -> None:
    bench_helper._bench_env(monkeypatch, REPORT_ED25519_PRIVATE_KEY="")
    with pytest.raises(deploy_bench.DeployError):
        deploy_bench.secrets_payload()


def test_prune_does_not_list_the_pair() -> None:
    live: list[dict[str, object]] = [{"name": name, "type": "secret_text"} for name in NAMES]
    assert prune.extras(live, prune.expected_names()) == []
    assert prune.extras(live, prune.bench_expected()) == []


@pytest.mark.parametrize("name", NAMES)
def test_an_empty_report_key_refuses_the_account_push(name: str) -> None:
    values = {var: "set" for _key, var, _source in pusher.KEYS}
    values[next(var for key, var, _source in pusher.KEYS if key == name)] = ""
    with pytest.raises(pusher.GuardError) as caught:
        pusher.check_nonempty(values, {"TARGET": "edge", "SUFFIX": "EU"})
    assert caught.value.name == name


def test_the_comments_beside_the_counts_name_the_pair() -> None:
    """Review 5c8df021.1 and .2: the fan-in comment states no stale count, and the payload-length comment accounts for the pair."""
    root = paths.repo_root()
    pusher_src = root.joinpath(".ci/rediacc_ci/deploy/set_account_worker_secrets.py").read_text(
        encoding="utf-8"
    )
    lines = pusher_src.splitlines()
    head = next(i for i, line in enumerate(lines) if line.startswith("SUFFIXED_PREFIXES"))
    assert "four PREFIXES" not in lines[head - 1]
    assert "report signing pair" in lines[head - 1]
    units = root.joinpath(".ci/rediacc_ci/tests/test_ops_units.py").read_text(encoding="utf-8")
    assert "REPORT_ED25519" in _comment_above_the_count_assert(units)


def _comment_above_the_count_assert(units: str) -> str:
    """The last line before the first `assert len(payload) == <n>` at or after the comment line that names REPORT_ED25519."""
    block = re.search(r"^[ \t]*#[^\n]*REPORT_ED25519[^\n]*$", units, re.MULTILINE)
    assert block, "no comment line names REPORT_ED25519"
    return (
        re.split(r"assert len\(payload\) == \d+", units[block.start() :])[0]
        .rstrip()
        .splitlines()[-1]
    )


def test_the_name_in_code_above_the_comment_block_is_not_the_anchor() -> None:
    """Review 6612ff05.1: the anchor is the comment line, not the first place the name appears, so a list entry above it leaves the read on the comment's own count assert."""
    comment = "    # 33 plus the two REPORT_ED25519 signing keys"
    units = (
        '    names = ["REPORT_ED25519_PRIVATE_KEY"]\n'
        "    assert len(payload) == 33\n"
        f"{comment}\n"
        "    assert len(payload) == 58\n"
    )
    assert _comment_above_the_count_assert(units) == comment


def test_a_count_assert_above_the_comment_block_is_not_the_one_read() -> None:
    """Review 21d87864.1: the search starts at the comment block, so an earlier count assert is ignored."""
    units = (
        "    assert len(payload) == 99\n"
        "    # 33 plus the two REPORT_ED25519 signing keys\n"
        "    assert len(payload) == 58\n"
    )
    assert "REPORT_ED25519" in _comment_above_the_count_assert(units)
