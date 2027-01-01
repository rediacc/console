"""`rediacc_ci.deploy.proxy_configs`: three proxy configs generated from one template, bench and dev held to the same refusals (agent/plans/PLAN-proxy-cd-six-targets.md box K1).

CONTROL FIRST. The real tree must pass `--check`, and every unplanted config must carry no refusal, so a refusal on a plant is the plant's doing. Each plant changes ONE thing in a copy of a real config and must be refused by name. The real files are never written: the stale-file case runs `--check` over a copy of the tree under `tmp_path`.
"""

from __future__ import annotations

import datetime
import json
import re
import shutil
import subprocess
import sys
import tomllib
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import proxy_configs as pc
from rediacc_ci.tests.retired_hosts import RETIRED_BENCH_HOST, RETIRED_PROXY_BENCH_HOST
from rediacc_ci.well_known import (
    PROXY_ASIA_HOST,
    PROXY_BENCH_HOST,
    PROXY_EU_HOST,
    PROXY_US_HOST,
)

US_DOMAIN = PROXY_US_HOST.removeprefix("proxy.")


if typing.TYPE_CHECKING:
    import pathlib

ROOT = paths.repo_root()
PROXY = ROOT.joinpath(*pc.PROXY_REL)
REGIONS = pc.load_regions(ROOT)
TARGETS = pc.targets(REGIONS)
ALL_REGIONS = frozenset(str(r["id"]) for r in REGIONS)


def real(key: str) -> str:
    return (PROXY / TARGETS[key].config).read_text(encoding="utf-8")


def refusals(text: str, key: str) -> list[str]:
    return pc.config_refusals(text, TARGETS[key], ALL_REGIONS)


def plant(text: str, old: str, new: str) -> str:
    assert old in text, "fixture drift: %r is not in the config" % old
    return text.replace(old, new, 1)


def copy_tree(dest: pathlib.Path) -> pathlib.Path:
    """The configs of the tree, with Rediacc AI off in production whatever the tree says, so that a test turns it on itself."""
    shutil.copy2(ROOT / pc.REGIONS_REL, dest / pc.REGIONS_REL)
    switch = dest.joinpath(*pc.AI_SWITCH_REL)
    switch.parent.mkdir(parents=True)
    doc = json.loads(ROOT.joinpath(*pc.AI_SWITCH_REL).read_text(encoding="utf-8"))
    switch.write_text(json.dumps({**doc, "production": "off"}), encoding="utf-8")
    consent = dest.joinpath(*pc.AI_CONSENT_REL)
    consent.parent.mkdir(parents=True)
    consent.write_text("export const AI_CONSENT_VERSION = 2;\n", encoding="utf-8")
    for rel in (pc.PROXY_REL, pc.ACCOUNT_REL):
        target = dest.joinpath(*rel)
        target.mkdir(parents=True)
        for path in ROOT.joinpath(*rel).glob(pc.CONFIG_GLOB):
            shutil.copy2(path, target / path.name)
    for region in ("eu", "us", "asia"):
        path = dest.joinpath(*pc.ACCOUNT_REL) / TARGETS[region].config
        text = path.read_text(encoding="utf-8")
        path.write_text(text.replace('REDIACC_AI = "on"', 'REDIACC_AI = "off"'), encoding="utf-8")
    return dest


# --- controls -------------------------------------------------------------------------------


def test_the_real_tree_passes_check() -> None:
    assert pc.check(ROOT) == []


def test_the_cli_check_exits_zero_on_the_real_tree() -> None:
    proc = subprocess.run(
        [sys.executable, "-m", pc.SELF, "--check"],
        cwd=ROOT,
        env={"PYTHONPATH": str(ROOT / ".ci"), "PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert "7 proxy configs hold" in proc.stdout


@pytest.mark.parametrize("key", sorted(TARGETS))
def test_every_unplanted_config_carries_no_refusal(key: str) -> None:
    assert refusals(real(key), key) == []


def test_seven_targets_and_five_generated() -> None:
    assert sorted(TARGETS) == sorted(
        ["eu", "us", "asia", "bench-eu", "bench-us", "bench-asia", "dev"]
    )
    assert sorted(t.key for t in TARGETS.values() if t.generated) == sorted(
        ["eu", "us", "asia", "bench-us", "bench-asia"]
    )


@pytest.mark.parametrize(
    ("key", "name", "route", "account"),
    [
        ("eu", "proxy-eu", PROXY_EU_HOST, "account-eu"),
        ("us", "proxy-us", PROXY_US_HOST, "account-us"),
        ("asia", "proxy-asia", PROXY_ASIA_HOST, "account-asia"),
    ],
)
def test_generated_targets_name_their_own_worker_route_and_account(
    key: str, name: str, route: str, account: str
) -> None:
    target = TARGETS[key]
    assert target.name == name
    assert target.routes == (route,)
    assert {s for _, s, _ in target.services} == {account}
    # The shared Workers keep ENVIRONMENT=edge, the CLI's update channel, like the account Workers.
    assert dict(target.variables)["ENVIRONMENT"] == "edge"


def test_no_proxy_config_or_template_names_executor_token() -> None:
    for path in PROXY.glob(pc.CONFIG_GLOB):
        assert pc.FORBIDDEN_TEXT not in path.read_text(encoding="utf-8"), path.name


# --- the planted refusals, one at a time ----------------------------------------------------------


def test_an_eu_account_service_in_the_us_config_is_refused() -> None:
    text = plant(
        real("us"),
        'binding = "ACCOUNT"\nservice = "account-us"',
        'binding = "ACCOUNT"\nservice = "account-eu"',
    )
    out = refusals(text, "us")
    assert any("ACCOUNT service 'account-eu' names eu, which is not us" in r for r in out), out


def test_a_prefixed_service_in_a_shared_config_is_refused() -> None:
    text = plant(
        real("eu"),
        'binding = "ISSUER"\nservice = "account-eu"',
        'binding = "ISSUER"\nservice = "stable-account-eu"',
    )
    out = refusals(text, "eu")
    assert any(
        "ISSUER service 'stable-account-eu' names stable, which is not eu" in r for r in out
    ), out


def test_a_proxy_eu_route_in_asia_is_refused() -> None:
    text = plant(real("asia"), f'"{PROXY_ASIA_HOST}"', f'"{PROXY_EU_HOST}"')
    out = refusals(text, "asia")
    assert any(f"route '{PROXY_EU_HOST}' names eu, which is not asia" in r for r in out), out


def test_environment_production_in_a_shared_config_is_refused() -> None:
    text = plant(real("us"), 'ENVIRONMENT = "edge"', 'ENVIRONMENT = "production"')
    out = refusals(text, "us")
    assert "vars.ENVIRONMENT is 'production', not 'edge'" in out, out


def test_an_otlp_eu_destination_in_us_is_refused() -> None:
    text = plant(real("us"), '"otlp-us-logs"', '"otlp-eu-logs"')
    out = refusals(text, "us")
    assert any("destination 'otlp-eu-logs' names eu, which is not us" in r for r in out), out
    assert any("observability.logs.destinations is ['otlp-eu-logs']" in r for r in out), out


def test_persist_true_is_refused() -> None:
    text = plant(real("asia"), "\npersist = false\n", "\npersist = true\n")
    out = refusals(text, "asia")
    assert any("observability.logs.persist is True" in r for r in out), out


def test_max_instances_on_the_durable_entry_is_refused() -> None:
    text = plant(
        real("eu"),
        'scheduling_policy = "durable_object"\n',
        'scheduling_policy = "durable_object"\nmax_instances = 25\n',
    )
    out = refusals(text, "eu")
    assert any("OrgExecutor sets max_instances" in r for r in out), out


def test_instance_type_on_the_durable_entry_is_refused() -> None:
    text = plant(
        real("bench-eu"),
        'scheduling_policy = "durable_object"\n',
        'scheduling_policy = "durable_object"\ninstance_type = "basic"\n',
    )
    out = refusals(text, "bench-eu")
    assert any("OrgExecutor sets instance_type" in r for r in out), out


def test_executor_cap_twenty_six_is_refused() -> None:
    text = plant(real("us"), 'EXECUTOR_CAP = "25"', 'EXECUTOR_CAP = "26"')
    out = refusals(text, "us")
    assert "vars.EXECUTOR_CAP is '26', over the ceiling of 25" in out, out


def test_executor_heavy_cap_six_is_refused() -> None:
    text = plant(real("us"), 'EXECUTOR_HEAVY_CAP = "5"', 'EXECUTOR_HEAVY_CAP = "6"')
    out = refusals(text, "us")
    assert "vars.EXECUTOR_HEAVY_CAP is '6', over the ceiling of 5" in out, out


def test_a_non_decimal_cap_is_refused() -> None:
    text = plant(real("dev"), 'EXECUTOR_CAP = "25"', "EXECUTOR_CAP = 25")
    out = refusals(text, "dev")
    assert "vars.EXECUTOR_CAP is 25, not a decimal string" in out, out


def test_an_executor_backend_var_is_refused() -> None:
    text = plant(
        real("eu"), 'EXECUTOR_CAP = "25"', 'EXECUTOR_BACKEND = "durable"\nEXECUTOR_CAP = "25"'
    )
    out = refusals(text, "eu")
    assert "vars.EXECUTOR_BACKEND is not one a eu config may carry" in out, out


# --- the bench-only reachability drill var (PLAN-org-executor-connect-timeout-relocate E15) ---


def test_the_committed_bench_config_carries_the_drill_var_and_passes() -> None:
    text = real("bench-eu")
    assert tomllib.loads(text)["vars"]["EGRESS_DRILL_PROBE"] == "192.0.2.10:22=72.61.137.225:22"
    assert refusals(text, "bench-eu") == []


@pytest.mark.parametrize("key", ["us", "eu"])
def test_the_drill_var_in_a_rendered_non_bench_config_is_refused(key: str) -> None:
    template = (PROXY / pc.TEMPLATE).read_text(encoding="utf-8")
    rendered = pc.render(template, TARGETS[key])
    assert refusals(rendered, key) == [], "control: the rendered %s config passes" % key
    text = plant(
        rendered, "[vars]\n", '[vars]\nEGRESS_DRILL_PROBE = "192.0.2.10:22=72.61.137.225:22"\n'
    )
    out = refusals(text, key)
    assert "vars.EGRESS_DRILL_PROBE is not one a %s config may carry" % key in out, out


@pytest.mark.parametrize(
    "value",
    ["", "192.0.2.10:22", "192.0.2.10:22=", "192.0.2.10:ssh=72.61.137.225:22", "a:22=b:70000"],
)
def test_a_malformed_drill_var_on_bench_is_refused(value: str) -> None:
    text = plant(
        real("bench-eu"),
        'EGRESS_DRILL_PROBE = "192.0.2.10:22=72.61.137.225:22"',
        'EGRESS_DRILL_PROBE = "%s"' % value,
    )
    out = refusals(text, "bench-eu")
    assert any(
        "vars.EGRESS_DRILL_PROBE is" in line and "not <host:port>" in line for line in out
    ), out


def test_a_bracketed_ipv6_drill_var_on_bench_passes() -> None:
    text = plant(
        real("bench-eu"),
        'EGRESS_DRILL_PROBE = "192.0.2.10:22=72.61.137.225:22"',
        'EGRESS_DRILL_PROBE = "[2001:db8::1]:22=[2001:db8::2]:2222"',
    )
    assert refusals(text, "bench-eu") == []


def test_the_drill_var_in_the_dev_config_is_refused() -> None:
    text = plant(
        real("dev"), "[vars]\n", '[vars]\nEGRESS_DRILL_PROBE = "192.0.2.10:22=72.61.137.225:22"\n'
    )
    out = refusals(text, "dev")
    assert "vars.EGRESS_DRILL_PROBE is not one a dev config may carry" in out, out


def test_the_held_back_ai_tier_is_offered_on_the_eu_bench_alone() -> None:
    assert tomllib.loads(real("bench-eu"))["vars"]["AI_BENCH_TIERS"] == "standard"
    for key in ("eu", "us", "asia", "dev"):
        text = plant(real(key), "[vars]\n", '[vars]\nAI_BENCH_TIERS = "standard"\n')
        out = refusals(text, key)
        assert "vars.AI_BENCH_TIERS is not one a %s config may carry" % key in out, out


def test_a_shared_server_and_a_bench_name_themselves_in_place_of_a_company() -> None:
    for key in ("eu", "us", "asia", "bench-eu", "bench-us", "bench-asia"):
        want = "bench" if key.startswith("bench") else "shared"
        assert tomllib.loads(real(key))["vars"]["AI_COMPANY_ID"] == want, key
        # Never the shape of a company id, so no company can be taken for either.
        assert not re.match(r"c[0-9a-f]", want)
        out = refusals(plant(real(key), 'AI_COMPANY_ID = "%s"\n' % want, ""), key)
        assert any("vars.AI_COMPANY_ID is None" in line for line in out), out


@pytest.mark.parametrize("value", ["", "gold", "standard, premium"])
def test_an_unknown_bench_tier_is_refused(value: str) -> None:
    text = plant(real("bench-eu"), 'AI_BENCH_TIERS = "standard"', 'AI_BENCH_TIERS = "%s"' % value)
    out = refusals(text, "bench-eu")
    assert any("vars.AI_BENCH_TIERS is" in line and "not a comma" in line for line in out), out


def test_a_missing_v2_migration_is_refused() -> None:
    text = plant(
        real("eu"),
        '[[migrations]]\ntag = "v2"\nnew_sqlite_classes = ["OrgExecutor", "ExecutorCapacity"]\n',
        "",
    )
    out = refusals(text, "eu")
    assert any("[[migrations]] is" in r and "v2" in r for r in out), out


def test_a_missing_capacity_binding_is_refused() -> None:
    text = plant(
        real("asia"),
        '[[durable_objects.bindings]]\nname = "EXECUTOR_CAPACITY"\nclass_name = "ExecutorCapacity"\n',
        "",
    )
    out = refusals(text, "asia")
    assert any("[[durable_objects.bindings]] is" in r for r in out), out


def test_a_missing_durable_entry_is_refused() -> None:
    text = plant(
        real("eu"),
        '[[containers]]\nclass_name = "OrgExecutor"\nscheduling_policy = "durable_object"\n\n'
        '[containers.images.executor]\ndockerfile = "./Dockerfile"\nbuild_context = "../.."\n',
        "",
    )
    out = refusals(text, "eu")
    assert any("[[containers]] is []" in r for r in out), out


def test_a_non_table_container_element_is_refused() -> None:
    config = tomllib.loads(real("eu"))
    assert not any("[[containers]] is" in r for r in pc._executor_refusals(config))
    config["containers"].append("stray")
    out = pc._executor_refusals(config)
    assert any("[[containers]] is" in r and "'stray'" in r for r in out), out


def test_a_wrong_durable_image_is_refused() -> None:
    text = plant(
        real("eu"), 'build_context = "../.."\n\n[[durable', 'build_context = "."\n\n[[durable'
    )
    out = refusals(text, "eu")
    assert any("OrgExecutor images is" in r for r in out), out


def test_a_legacy_entry_beside_the_durable_one_is_refused() -> None:
    text = plant(
        real("bench-eu"),
        '[[containers]]\nclass_name = "OrgExecutor"',
        '[[containers]]\nclass_name = "ExecutorContainer"\nimage = "./Dockerfile"\n'
        'image_build_context = "../.."\ninstance_type = "basic"\nmax_instances = 25\n\n'
        '[[containers]]\nclass_name = "OrgExecutor"',
    )
    out = refusals(text, "bench-eu")
    assert any("[[containers]] is ['ExecutorContainer', 'OrgExecutor']" in r for r in out), out


def test_the_legacy_binding_is_refused() -> None:
    text = plant(
        real("bench-eu"),
        '[[durable_objects.bindings]]\nname = "ORG_EXECUTOR"',
        '[[durable_objects.bindings]]\nname = "EXECUTOR"\nclass_name = "ExecutorContainer"\n\n'
        '[[durable_objects.bindings]]\nname = "ORG_EXECUTOR"',
    )
    out = refusals(text, "bench-eu")
    assert any("[[durable_objects.bindings]] is" in r for r in out), out


def test_a_missing_v3_migration_is_refused() -> None:
    text = plant(
        real("us"), '\n[[migrations]]\ntag = "v3"\ndeleted_classes = ["ExecutorContainer"]\n', ""
    )
    out = refusals(text, "us")
    assert any("[[migrations]] is" in r and "v3" in r for r in out), out


def test_a_missing_memory_of_used_approvals_is_refused() -> None:
    binding = (
        '[[durable_objects.bindings]]\nname = "SPENT_APPROVALS"\nclass_name = "SpentApprovals"\n'
    )
    out = refusals(plant(real("eu"), binding, ""), "eu")
    assert any("[[durable_objects.bindings]] is" in r for r in out), out
    migration = '[[migrations]]\ntag = "v4"\nnew_sqlite_classes = ["SpentApprovals"]\n'
    out = refusals(plant(real("bench-eu"), migration, ""), "bench-eu")
    assert any("[[migrations]] is" in r and "v4" in r for r in out), out


def test_an_env_table_is_refused() -> None:
    text = real("eu") + '\n[env.x]\nname = "proxy-x"\n'
    out = refusals(text, "eu")
    assert any("[env.*] table" in r for r in out), out


def test_an_account_id_key_is_refused() -> None:
    text = 'account_id = "0123456789abcdef"\n' + real("bench-eu")
    out = refusals(text, "bench-eu")
    assert "top-level key 'account_id' is not one a proxy config may carry" in out, out


def test_executor_token_in_bench_is_refused() -> None:
    text = plant(real("bench-eu"), "[vars]\n", '[vars]\nEXECUTOR_TOKEN = "rdt_x"\n')
    out = refusals(text, "bench-eu")
    assert any("names EXECUTOR_TOKEN" in r for r in out), out
    assert "vars.EXECUTOR_TOKEN is not one a bench-eu config may carry" in out, out


def test_a_missing_issuer_binding_is_refused() -> None:
    text = plant(real("us"), 'binding = "ISSUER"', 'binding = "OTHER"')
    out = refusals(text, "us")
    assert any("the ISSUER service binding is []" in r for r in out), out
    assert "[[services]] binding 'OTHER' is not one a us config may carry" in out, out


def test_a_wrong_entrypoint_is_refused() -> None:
    text = plant(real("eu"), 'entrypoint = "ExecutorIssuer"', 'entrypoint = "CloudflareInternal"')
    out = refusals(text, "eu")
    assert (
        "the ISSUER service binding's entrypoint is 'CloudflareInternal', not 'ExecutorIssuer'"
        in out
    ), out


def test_a_production_word_in_the_bench_name_is_refused() -> None:
    text = plant(real("bench-eu"), 'name = "proxy-bench"', 'name = "proxy-bench-prod"')
    out = refusals(text, "bench-eu")
    assert any("name 'proxy-bench-prod' names prod, which is not bench" in r for r in out), out


def test_a_stale_generated_file_is_refused(tmp_path: pathlib.Path) -> None:
    root = copy_tree(tmp_path)
    assert pc.check(root) == []
    path = root.joinpath(*pc.PROXY_REL) / "wrangler.us.toml"
    path.write_text(path.read_text(encoding="utf-8") + "# hand edit\n", encoding="utf-8")
    out = pc.check(root)
    stale = (
        "workers/proxy/wrangler.us.toml is stale: it differs from what wrangler.template.toml and "
        "regions.json generate; run `PYTHONPATH=.ci python3 -m rediacc_ci.deploy.proxy_configs`"
    )
    assert out == [stale], out


def test_generate_repairs_a_stale_file(tmp_path: pathlib.Path) -> None:
    root = copy_tree(tmp_path)
    path = root.joinpath(*pc.PROXY_REL) / "wrangler.asia.toml"
    path.write_text("stale\n", encoding="utf-8")
    assert pc.write(root) == ["wrangler.asia.toml"]
    assert pc.check(root) == []


def test_a_stray_wrangler_toml_is_refused(tmp_path: pathlib.Path) -> None:
    root = copy_tree(tmp_path)
    shutil.copy2(PROXY / "wrangler.eu.toml", root.joinpath(*pc.PROXY_REL) / "wrangler.toml")
    out = pc.check(root)
    assert any(r.startswith("workers/proxy/wrangler.toml is no known proxy target") for r in out), (
        out
    )


def test_an_account_config_bound_to_another_regions_proxy_is_refused(
    tmp_path: pathlib.Path,
) -> None:
    root = copy_tree(tmp_path)
    path = root.joinpath(*pc.ACCOUNT_REL) / "wrangler.us.toml"
    path.write_text(
        plant(
            path.read_text(encoding="utf-8"),
            'service = "proxy-us"',
            'service = "proxy-eu"',
        ),
        encoding="utf-8",
    )
    out = pc.check(root)
    assert any(
        "workers/account/wrangler.us.toml: the EXECUTOR service binding is ['proxy-eu']" in r
        for r in out
    ), out
    assert any("EXECUTOR service 'proxy-eu' names eu, which is not us" in r for r in out), out


def test_a_regions_license_signer_binding_is_judged_by_its_own_name(
    tmp_path: pathlib.Path,
) -> None:
    """The bench config binds `signer-bench-eu` and passes; another region's signer in the us config is refused (controls in both directions)."""
    assert pc.check(ROOT) == []
    root = copy_tree(tmp_path)
    path = root.joinpath(*pc.ACCOUNT_REL) / "wrangler.us.toml"
    path.write_text(
        plant(path.read_text(encoding="utf-8"), 'service = "signer-us"', 'service = "signer-eu"'),
        encoding="utf-8",
    )
    out = pc.check(root)
    assert any("LICENSE_SIGNER service 'signer-eu' names eu, which is not us" in r for r in out), (
        out
    )


def test_the_bench_config_binds_only_the_bench_signer_of_its_own_region(
    tmp_path: pathlib.Path,
) -> None:
    """Review e882aaa3.1: `signer-bench-us` in the REGION eu bench config is refused, as is an unknown bench signer."""
    root = copy_tree(tmp_path)
    path = root.joinpath(*pc.ACCOUNT_REL) / "wrangler.bench-eu.toml"
    text = path.read_text(encoding="utf-8")
    path.write_text(
        plant(text, 'service = "signer-bench-eu"', 'service = "signer-bench-us"'), encoding="utf-8"
    )
    out = pc.check(root)
    assert any(
        "LICENSE_SIGNER service 'signer-bench-us' names us, which is not bench" in r for r in out
    ), out
    path.write_text(
        plant(text, 'service = "signer-bench-eu"', 'service = "signer-bench-zz"'), encoding="utf-8"
    )
    out = pc.check(root)
    assert any(
        "LICENSE_SIGNER service 'signer-bench-zz' is not the signer of bench" in r for r in out
    ), out


def test_a_well_known_host_disagreeing_with_regions_json_is_refused(tmp_path: pathlib.Path) -> None:
    root = copy_tree(tmp_path)
    path = root / pc.REGIONS_REL
    path.write_text(
        path.read_text(encoding="utf-8").replace(
            f'"domain": "{US_DOMAIN}"', '"domain": "usa.rediacc.cloud"'
        ),
        encoding="utf-8",
    )
    out = pc.check(root)
    assert any(
        f"the us proxy host is '{PROXY_US_HOST}', not 'proxy.usa.rediacc.cloud'" in r for r in out
    ), out


# --- the regional benches (PLAN-multi-region-bench.md box W2) ---------------------------------------------


def _bench_row(rid: str) -> dict:
    return next(r for r in REGIONS if r["id"] == rid)


@pytest.mark.parametrize("rid", ["us", "asia"])
def test_a_regional_bench_target_is_read_from_the_regions_bench_object(rid: str) -> None:
    bench = _bench_row(rid)["bench"]
    target = TARGETS["bench-" + rid]
    assert target.generated
    assert target.name == bench["proxyWorkerName"]
    assert target.routes == (bench["proxyHost"],)
    assert target.account_url == "https://" + bench["host"]
    assert dict(target.variables) == {
        "ACCOUNT_URL": "https://" + bench["host"],
        "REGION": rid,
        "ENVIRONMENT": "bench",
        "AI_GATEWAY_ACCOUNT_ID": pc.AI_GATEWAY_ACCOUNT_ID,
        "AI_GATEWAY_ID": "rediacc-bench",
        "AI_COMPANY_ID": "bench",
    }
    assert {s for _, s, _ in target.services} == {bench["workerName"]}
    # Control: the home bench stays the hand-written one, with the drill var allowed.
    assert not TARGETS["bench-eu"].generated
    assert TARGETS["bench-eu"].optional_variables == pc.BENCH_OPTIONAL_VARS
    assert target.optional_variables == frozenset()


@pytest.mark.parametrize("rid", ["us", "asia"])
def test_a_regional_bench_toml_that_disagrees_with_regions_json_is_refused(rid: str) -> None:
    key = "bench-" + rid
    assert refusals(real(key), key) == [], "control: the committed %s passes" % key
    host = _bench_row(rid)["bench"]["proxyHost"]
    text = plant(real(key), host, host.replace("bench-", "bench-x"))
    out = refusals(text, key)
    assert any("routes are" in r for r in out), out
    text = plant(real(key), 'REGION = "%s"' % rid, 'REGION = "eu"')
    assert any("vars.REGION is 'eu'" in r for r in refusals(text, key))


def test_the_us_bench_binding_an_eu_account_is_refused_by_name() -> None:
    text = plant(
        real("bench-us"),
        'binding = "ACCOUNT"\nservice = "account-bench-us"',
        'binding = "ACCOUNT"\nservice = "account-bench"',
    )
    out = refusals(text, "bench-us")
    assert any("the ACCOUNT service binding is" in r for r in out), out


def test_a_stale_generated_regional_bench_is_refused(tmp_path: pathlib.Path) -> None:
    assert pc.check(ROOT) == []
    root = copy_tree(tmp_path)
    path = root.joinpath(*pc.PROXY_REL) / "wrangler.bench-asia.toml"
    path.write_text(path.read_text(encoding="utf-8") + "# hand edit\n", encoding="utf-8")
    out = pc.check(root)
    assert any("wrangler.bench-asia.toml is stale" in r for r in out), out


def test_a_regional_bench_toml_with_no_bench_object_is_no_known_target(
    tmp_path: pathlib.Path,
) -> None:
    root = copy_tree(tmp_path)
    doc = json.loads((root / pc.REGIONS_REL).read_text(encoding="utf-8"))
    del next(r for r in doc["regions"] if r["id"] == "us")["bench"]
    (root / pc.REGIONS_REL).write_text(json.dumps(doc), encoding="utf-8")
    out = pc.check(root)
    assert any("wrangler.bench-us.toml is no known proxy target" in r for r in out), out


def test_the_home_bench_object_must_agree_with_well_known(tmp_path: pathlib.Path) -> None:
    root = copy_tree(tmp_path)
    doc = json.loads((root / pc.REGIONS_REL).read_text(encoding="utf-8"))
    next(r for r in doc["regions"] if r["id"] == "eu")["bench"]["host"] = RETIRED_BENCH_HOST
    (root / pc.REGIONS_REL).write_text(json.dumps(doc), encoding="utf-8")
    out = pc.check(root)
    assert any("WK_BENCH_ORIGIN is" in r for r in out), out


def test_the_home_region_must_carry_a_bench_object(tmp_path: pathlib.Path) -> None:
    root = copy_tree(tmp_path)
    doc = json.loads((root / pc.REGIONS_REL).read_text(encoding="utf-8"))
    del next(r for r in doc["regions"] if r["id"] == "eu")["bench"]
    (root / pc.REGIONS_REL).write_text(json.dumps(doc), encoding="utf-8")
    out = pc.check(root)
    assert any("carries no bench object" in r for r in out), out


@pytest.mark.parametrize("rid", ["us", "asia"])
def test_a_regional_bench_account_serving_another_region_is_refused(
    tmp_path: pathlib.Path, rid: str
) -> None:
    root = copy_tree(tmp_path)
    path = root.joinpath(*pc.ACCOUNT_REL) / ("wrangler.bench-%s.toml" % rid)
    path.write_text(
        plant(path.read_text(encoding="utf-8"), 'REGION = "%s"' % rid, 'REGION = "eu"'),
        encoding="utf-8",
    )
    out = pc.check(root)
    assert any("[vars] REGION is 'eu', not '%s'" % rid in r for r in out), out


def test_a_placeholder_database_id_is_allowed_only_while_the_bench_is_not_deployable(
    tmp_path: pathlib.Path,
) -> None:
    """Hermetic: every committed bench is deployable with a real id, so the placeholder state is planted on a copy of the us bench. Control: the committed tree passes. Flipping either side alone is refused."""
    assert pc.check(ROOT) == []
    root = copy_tree(tmp_path)
    toml = root.joinpath(*pc.ACCOUNT_REL) / "wrangler.bench-us.toml"
    real_toml = toml.read_text(encoding="utf-8")
    placeholder = re.sub(
        r'(binding = "DB"[^\n]*\n(?:[^\n]*\n)*?database_id = )"[^"]*"',
        r'\1"%s"' % pc.PLACEHOLDER_D1_ID,
        real_toml,
        count=1,
    )
    assert placeholder != real_toml, "fixture drift: no DB database_id to plant"
    doc = json.loads((root / pc.REGIONS_REL).read_text(encoding="utf-8"))
    us = next(r for r in doc["regions"] if r["id"] == "us")["bench"]

    def check(text: str, deployable: bool) -> list[str]:
        toml.write_text(text, encoding="utf-8")
        us["deployable"] = deployable
        (root / pc.REGIONS_REL).write_text(json.dumps(doc), encoding="utf-8")
        return pc.check(root)

    out = check(placeholder, True)
    assert any("marked deployable but its DB database_id" in r for r in out), out
    assert not any(
        "deployable but" in r or "not deployable" in r for r in check(placeholder, False)
    )
    out = check(real_toml, False)
    assert any(
        "wrangler.bench-us.toml: the bench is marked not deployable but its DB database_id" in r
        for r in out
    ), out


# --- the eu bench routes only its renamed proxy host (PLAN-multi-region-bench M4 retired the second proxy host) ---


def test_the_eu_bench_routes_only_the_bench_eu_host() -> None:
    assert TARGETS["bench-eu"].routes == (PROXY_BENCH_HOST,)
    assert refusals(real("bench-eu"), "bench-eu") == []


def test_an_eu_bench_config_that_dropped_its_route_is_refused() -> None:
    text = plant(
        real("bench-eu"),
        '  { pattern = "%s", custom_domain = true }\n' % PROXY_BENCH_HOST,
        "",
    )
    out = refusals(text, "bench-eu")
    assert any(r.startswith("routes are []") for r in out), out


def test_an_eu_bench_config_that_routes_the_retired_host_is_refused() -> None:
    text = plant(
        real("bench-eu"),
        '  { pattern = "%s", custom_domain = true }' % PROXY_BENCH_HOST,
        '  { pattern = "%s", custom_domain = true },\n  { pattern = "%s", custom_domain = true }'
        % (PROXY_BENCH_HOST, RETIRED_PROXY_BENCH_HOST),
    )
    out = refusals(text, "bench-eu")
    assert any(
        r.startswith("routes are [") and "not exactly [%r]" % PROXY_BENCH_HOST in r for r in out
    ), out
    assert any(RETIRED_PROXY_BENCH_HOST in r for r in out), out


def test_a_regional_bench_keeps_exactly_one_route() -> None:
    assert TARGETS["bench-us"].routes == (_bench_row("us")["bench"]["proxyHost"],)


# --- review 03a46e1f.2: the ownership set of a bench target ---


@pytest.mark.parametrize("key", [k for k in TARGETS if k.startswith("bench-")])
def test_a_bench_target_owns_the_bench_token_and_its_own_region(key: str) -> None:
    """A bench Worker is named for its region (`proxy-bench-us`), so that region's token is its own and the other regions' tokens are foreign."""
    region = key.removeprefix("bench-")
    assert TARGETS[key].own_tokens == frozenset({"bench", region})
    assert refusals(real(key), key) == []
    other = next(r for r in sorted(ALL_REGIONS) if r != region)
    name = TARGETS[key].name
    text = plant(real(key), 'name = "%s"' % name, 'name = "%s-%s"' % (name, other))
    out = refusals(text, key)
    assert any("names %s, which is not %s" % (other, key) in r for r in out), out


# ---- the switch of Rediacc AI in the account configs ----


CONTRACTS = "2027-01-10 the operator: the data contracts with the model companies"


CLEANED = "2026-12-20 cyber: seen green in eu, us and asia"
FINAL = {"2": {"sha256": "x", "final": "2027-01-10 the operator: the text of the lawyers"}}


def set_switch(
    tree: pathlib.Path,
    production: str,
    contracts: object,
    texts: object = FINAL,
    cleaned: object = CLEANED,
    stopped: object = "floor",
) -> None:
    doc = {
        "production": production,
        "production_since": "2026-12-25",
        "contracts_in_place": contracts,
        "log_cleanup_seen": cleaned,
        "stopped_calls": stopped,
        "consent_texts": texts,
    }
    tree.joinpath(*pc.AI_SWITCH_REL).write_text(json.dumps(doc), encoding="utf-8")


def turn(tree: pathlib.Path, name: str, old: str, new: str) -> None:
    path = tree.joinpath(*pc.ACCOUNT_REL) / name
    path.write_text(plant(path.read_text(encoding="utf-8"), old, new), encoding="utf-8")


def test_rediacc_ai_is_what_the_switch_file_says_in_production_and_on_on_every_bench() -> None:
    for key in ("eu", "us", "asia", "bench-eu", "bench-us", "bench-asia"):
        text = (ROOT.joinpath(*pc.ACCOUNT_REL) / TARGETS[key].config).read_text(encoding="utf-8")
        want = "on" if key.startswith("bench") else pc.production_ai_switch(ROOT)
        assert tomllib.loads(text)["vars"][pc.AI_SWITCH_VAR] == want, key


@pytest.mark.parametrize("name", ["wrangler.eu.toml", "wrangler.us.toml", "wrangler.asia.toml"])
def test_a_production_config_that_switches_rediacc_ai_on_is_refused(
    tmp_path: pathlib.Path, name: str
) -> None:
    tree = copy_tree(tmp_path)
    set_switch(tree, "off", "", stopped="")
    turn(tree, name, 'REDIACC_AI = "off"', 'REDIACC_AI = "on"')
    hits = [r for r in pc.check(tree) if name in r]
    assert any("vars.REDIACC_AI is 'on'" in r and "says 'off' for production" in r for r in hits)


@pytest.mark.parametrize("contracts", ["", None, True, "yes", "2027-01-10", "2027-01-10 someone:"])
def test_production_needs_the_line_about_the_contracts(
    tmp_path: pathlib.Path, contracts: object
) -> None:
    tree = copy_tree(tmp_path)
    set_switch(tree, "on", contracts)
    turn(tree, "wrangler.eu.toml", 'REDIACC_AI = "off"', 'REDIACC_AI = "on"')
    assert any("contracts_in_place is" in r and "wrangler.eu.toml" in r for r in pc.check(tree))


GREEN = "seen green in eu, us and asia"
REGION_IDS = ["eu", "us", "asia"]


@pytest.mark.parametrize(
    "cleaned",
    [
        "",
        None,
        True,
        "2026-12-20",
        "cyber: " + GREEN,
        "2026-12-20 cyber: not green in eu, us and asia",
        "2026-12-20 cyber: not " + GREEN,
        "2026-12-20 cyber: never " + GREEN,
        "2026-12-20 cyber: " + GREEN + ", or not",
        "2026-12-20 cyber: seen green in eu and us",
        "2026-12-20 cyber: seen green in Europe, us and asia",
        "2026-12-20 eu us asia: seen green",
        "2026-02-30 cyber: " + GREEN,
    ],
)
def test_production_waits_until_the_log_cleanup_was_seen_in_every_region(
    tmp_path: pathlib.Path, cleaned: object
) -> None:
    tree = copy_tree(tmp_path)
    set_switch(tree, "on", CONTRACTS, cleaned=cleaned)
    with pytest.raises(
        pc.ConfigError, match=r"log_cleanup_seen is .*seen green in eu, us and asia"
    ):
        pc.production_ai_switch(tree)
    set_switch(tree, "on", CONTRACTS)
    assert pc.production_ai_switch(tree) == "on"


@pytest.mark.parametrize(
    ("seen", "since", "today", "why"),
    [
        ("2026-12-26", "2026-12-26", "2026-12-26", ""),
        ("2026-12-19", "2026-12-26", "2026-12-26", ""),
        ("2026-12-18", "2026-12-26", "2026-12-26", "not within the 7 days"),
        ("2026-12-27", "2026-12-26", "2026-12-26", "not within the 7 days"),
        ("2026-12-26", "2026-12-27", "2026-12-26", "a day that has not come"),
        ("2026-12-26", "", "2026-12-26", "not the day of the switch"),
        ("2026-12-26", None, "2026-12-26", "not the day of the switch"),
        ("2026-12-26", "tomorrow", "2026-12-26", "not the day of the switch"),
        # A deploy long after the switch reads the same lines.
        ("2026-12-26", "2026-12-26", "2027-09-01", ""),
    ],
)
def test_the_look_at_the_log_cleanup_counts_to_the_day_of_the_switch(
    seen: str, since: object, today: str, why: str
) -> None:
    doc = {"log_cleanup_seen": "%s cyber: %s" % (seen, GREEN), "production_since": since}
    said = pc.cleanup_refusal(doc, REGION_IDS, datetime.date.fromisoformat(today))
    assert why in said
    assert bool(said) is bool(why)


def test_with_that_line_production_may_be_on_and_must_be_on_everywhere(
    tmp_path: pathlib.Path,
) -> None:
    tree = copy_tree(tmp_path)
    set_switch(tree, "on", CONTRACTS)
    for name in ("wrangler.eu.toml", "wrangler.us.toml"):
        turn(tree, name, 'REDIACC_AI = "off"', 'REDIACC_AI = "on"')
    hits = [r for r in pc.check(tree) if pc.AI_SWITCH_VAR in r]
    assert len(hits) == 1, hits
    assert "wrangler.asia.toml" in hits[0]


@pytest.mark.parametrize("line", ["", 'REDIACC_AI = ""\n', "REDIACC_AI = true\n"])
def test_a_shared_config_says_the_switch_in_words(tmp_path: pathlib.Path, line: str) -> None:
    tree = copy_tree(tmp_path)
    for name, value in (("wrangler.eu.toml", "off"), ("wrangler.bench-eu.toml", "on")):
        turn(tree, name, 'REDIACC_AI = "%s"\n' % value, line)
        assert any(name in r and "not off or on" in r for r in pc.check(tree)), name


def test_a_switch_file_that_cannot_be_read_refuses_production(tmp_path: pathlib.Path) -> None:
    tree = copy_tree(tmp_path)
    tree.joinpath(*pc.AI_SWITCH_REL).unlink()
    assert any("rediacc-ai.json cannot be read" in r for r in pc.check(tree))


def test_production_waits_for_the_final_consent_text(tmp_path: pathlib.Path) -> None:
    tree = copy_tree(tmp_path)
    set_switch(tree, "on", CONTRACTS)
    assert pc.production_ai_switch(tree) == "on"
    consent = tree.joinpath(*pc.AI_CONSENT_REL)
    consent.write_text("export const AI_CONSENT_VERSION = 3;\n", encoding="utf-8")
    with pytest.raises(pc.ConfigError, match="does not say that version 3 of the text"):
        pc.production_ai_switch(tree)
    consent.unlink()
    with pytest.raises(pc.ConfigError, match="cannot be read"):
        pc.production_ai_switch(tree)


@pytest.mark.parametrize(
    "texts",
    [
        None,
        {},
        {"1": FINAL["2"]},
        {"2": {"sha256": "x", "final": ""}},
        {"2": {"sha256": "x", "final": "yes"}},
        {"2": {"sha256": "x"}},
    ],
)
def test_a_consent_text_nobody_called_final_keeps_production_off(
    tmp_path: pathlib.Path, texts: object
) -> None:
    tree = copy_tree(tmp_path)
    set_switch(tree, "on", CONTRACTS, texts)
    with pytest.raises(pc.ConfigError, match="does not say that version 2 of the text"):
        pc.production_ai_switch(tree)


def test_the_real_list_names_the_version_in_force() -> None:
    text = ROOT.joinpath(*pc.AI_CONSENT_REL).read_text(encoding="utf-8")
    version = pc.AI_CONSENT_VERSION_RE.search(text)
    doc = json.loads(ROOT.joinpath(*pc.AI_SWITCH_REL).read_text(encoding="utf-8"))
    assert version
    assert version[1] in doc["consent_texts"]


def test_a_text_nobody_called_final_holds_up_nothing_while_production_is_off(
    tmp_path: pathlib.Path,
) -> None:
    tree = copy_tree(tmp_path)
    set_switch(tree, "off", "", {})
    assert pc.production_ai_switch(tree) == "off"


CALLER_SIGNAL = "enable_request_signal"


def test_only_the_benches_hear_that_a_caller_has_gone() -> None:
    """Production gets the flag in a step of its own, once the bench has shown what it changes."""
    carry = {
        key for key in TARGETS if CALLER_SIGNAL in tomllib.loads(real(key))["compatibility_flags"]
    }
    assert carry == {"bench-eu", "bench-us", "bench-asia"}


@pytest.mark.parametrize("key", ["eu", "us", "asia", "dev"])
def test_the_caller_signal_flag_outside_the_benches_is_refused(key: str) -> None:
    text = plant(real(key), '["nodejs_compat"]', '["nodejs_compat", "%s"]' % CALLER_SIGNAL)
    assert any("compatibility_flags" in r for r in refusals(text, key)), refusals(text, key)


def test_a_company_config_is_rendered_without_the_caller_signal_flag() -> None:
    assert pc.compatibility_flags("c0123456789abcdef") == ["nodejs_compat"]


# ---- how far the nightly cost check trusts the log for a stopped call ----


SHARED = ("wrangler.eu.toml", "wrangler.us.toml", "wrangler.asia.toml")
BENCHES = ("wrangler.bench-eu.toml", "wrangler.bench-us.toml", "wrangler.bench-asia.toml")


def test_the_benches_trust_the_log_and_production_says_what_the_file_says() -> None:
    for names, want in ((BENCHES, "trust"), (SHARED, pc.production_stopped_calls(ROOT))):
        for name in names:
            text = (ROOT.joinpath(*pc.ACCOUNT_REL) / name).read_text(encoding="utf-8")
            assert tomllib.loads(text)["vars"][pc.STOPPED_CALLS_VAR] == want, name


@pytest.mark.parametrize("stopped", ["", None, "yes", True])
def test_production_is_not_switched_on_before_somebody_decided(
    tmp_path: pathlib.Path, stopped: object
) -> None:
    tree = copy_tree(tmp_path)
    set_switch(tree, "on", CONTRACTS, stopped=stopped)
    with pytest.raises(pc.ConfigError, match="stopped_calls is"):
        pc.production_ai_switch(tree)
    for decided in pc.STOPPED_CALLS_VALUES:
        set_switch(tree, "on", CONTRACTS, stopped=decided)
        assert pc.production_ai_switch(tree) == "on"


@pytest.mark.parametrize(
    ("name", "old", "new"),
    [
        ("wrangler.eu.toml", "", "trust"),
        ("wrangler.asia.toml", "", "floor"),
        ("wrangler.bench-eu.toml", "trust", "floor"),
        ("wrangler.bench-us.toml", "trust", ""),
    ],
)
def test_a_config_that_decides_by_itself_is_refused(
    tmp_path: pathlib.Path, name: str, old: str, new: str
) -> None:
    tree = copy_tree(tmp_path)
    set_switch(tree, "off", "", stopped="")
    line = 'AI_STOPPED_CALLS = "%s"'
    for shared in SHARED:
        path = tree.joinpath(*pc.ACCOUNT_REL) / shared
        text = path.read_text(encoding="utf-8")
        path.write_text(re.sub(r'AI_STOPPED_CALLS = "\w*"', line % "", text), encoding="utf-8")
    assert not [r for r in pc.check(tree) if pc.STOPPED_CALLS_VAR in r]
    turn(tree, name, line % old, line % new)
    hits = [r for r in pc.check(tree) if pc.STOPPED_CALLS_VAR in r]
    assert len(hits) == 1, hits
    assert name in hits[0]
