"""`check:ci-region-consistency`, driven as a process over a fixture root copied from the real tree's own inputs.

WHAT THIS ADDS TO `--selftest`. The controls plant into parsed dicts; here the entry point reads real files through `--root`, so the TOML and JSON parsing, the file discovery for all eight tomls, the matrix and the exit codes are proven on the bytes the tree really has. The fixture starts from a copy and is made consistent first (`_clean`), so each plant below is judged against a green run, not against whatever the real tree currently carries.
"""

import copy
import json
import pathlib
import shutil
import sys
import tomllib

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import proxy_configs
from rediacc_ci.quality import region_consistency_offline as rco
from rediacc_ci.tests.gates import harness
from rediacc_ci.tests.retired_hosts import RETIRED_BENCH_HOST, RETIRED_PROXY_BENCH_HOST
from rediacc_ci.well_known import BENCH_ORIGIN

ROOT = paths.repo_root()
GATE = paths.from_root(".ci", "scripts", "quality", "check_region_consistency.py")
STEMS = ("eu", "us", "asia", "bench-eu", "bench-us", "bench-asia")
COPIED = (
    "regions.json",
    ".ci/config/secret-supply.json",
    ".ci/rediacc_ci/ops/deploy_bench.py",
    *("workers/account/wrangler.%s.toml" % s for s in STEMS),
    *("workers/proxy/wrangler.%s.toml" % s for s in STEMS),
)
BENCH_TOML = "workers/account/wrangler.bench-eu.toml"


def _plant(root: pathlib.Path, rel: str, old: str, new: str) -> None:
    path = root / rel
    text = path.read_text(encoding="utf-8")
    assert text.count(old) == 1, (
        "the plant's needle is not exactly once in %s; the fixture drifted" % rel
    )
    path.write_text(text.replace(old, new, 1), encoding="utf-8")


def _root(tmp_path: pathlib.Path) -> pathlib.Path:
    root = tmp_path / "root"
    for rel in COPIED:
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / rel, root / rel)
    return root


def _clean(tmp_path: pathlib.Path) -> pathlib.Path:
    """The copy of the real tree, unaltered: it is consistent since bench's invocation logs were aligned (581206c7b)."""
    return _root(tmp_path)


def _gate(*args: str) -> harness.RunResult:
    return harness.run([sys.executable, str(GATE), *args], cwd=ROOT)


def test_selftest_passes():
    result = _gate("--selftest")
    assert result.rc == 0, result.combined
    assert "control(s) passed" in result.out


def test_the_real_tree_is_judged_over_all_four_targets():
    result = _gate()
    assert result.rc in (0, 1), result.combined
    assert "4 target(s), 4 account + 4 proxy toml(s), 4 profile(s)" in result.combined
    for target in ("eu", "us", "asia", "bench-eu"):
        assert "\n  %s " % target in result.out, result.out


def test_a_consistent_fixture_is_green_and_prints_its_shape(tmp_path):
    result = _gate("--root", str(_clean(tmp_path)))
    assert result.rc == 0, result.combined
    assert "consistent: 4 target(s)" in result.out
    assert "exempt bench assets.directory" in result.out, (
        "an exemption must stay visible on a green run"
    )


PLANTS = [
    (
        "regions",
        "regions.json",
        '"backupR2": { "name": "backups-us" }',
        '"backupR2": { "name": "backup-us" }',
        "us          regions",
    ),
    (
        "account-bucket",
        "workers/account/wrangler.asia.toml",
        'bucket_name = "configs-asia"',
        'bucket_name = "configs-us"',
        "asia        account",
    ),
    (
        "account-jurisdiction",
        "workers/account/wrangler.eu.toml",
        'bucket_name = "backups-eu"\njurisdiction = "eu"',
        'bucket_name = "backups-eu"',
        "eu          account",
    ),
    (
        "account-executor",
        "workers/account/wrangler.us.toml",
        'binding = "EXECUTOR"\nservice = "proxy-us"',
        'binding = "EXECUTOR"\nservice = "proxy-eu"',
        "us          account",
    ),
    (
        "account-grant-revoker",
        "workers/account/wrangler.us.toml",
        'binding = "AGENT_GRANT_REVOKER"\nservice = "proxy-us"',
        'binding = "AGENT_GRANT_REVOKER"\nservice = "proxy-eu"',
        "us          account",
    ),
    (
        "account-audit-bucket",
        "workers/account/wrangler.us.toml",
        'binding = "AUDIT_BUCKET"\nbucket_name = "audit-us"',
        'binding = "AUDIT_BUCKET"\nbucket_name = "audit-eu"',
        "us          account",
    ),
    (
        "account-audit-jurisdiction",
        "workers/account/wrangler.eu.toml",
        'bucket_name = "audit-eu"\njurisdiction = "eu"',
        'bucket_name = "audit-eu"',
        "eu          account",
    ),
    (
        "account-forensics-queue",
        "workers/account/wrangler.asia.toml",
        'binding = "FORENSICS_COMPACT_QUEUE"\nqueue = "forensics-compact-asia"',
        'binding = "FORENSICS_COMPACT_QUEUE"\nqueue = "forensics-compact-us"',
        "asia        account",
    ),
    (
        "account-forensics-bucket-var",
        "workers/account/wrangler.bench-eu.toml",
        'ACCOUNT_FORENSICS_S3_BUCKET = "forensics-bench"',
        'ACCOUNT_FORENSICS_S3_BUCKET = "forensics-eu"',
        "bench-eu    account",
    ),
    (
        "regions-audit-bucket",
        "regions.json",
        '"auditR2": { "name": "audit-asia" },',
        '"auditR2": { "name": "audit-eu" },',
        "asia        regions",
    ),
    (
        "account-shape",
        "workers/account/wrangler.us.toml",
        'crons = ["17 * * * *", "0 3 * * *", "*/5 * * * *"]',
        'crons = ["17 * * * *", "0 4 * * *", "*/5 * * * *"]',
        "us          account",
    ),
    (
        "proxy",
        "workers/proxy/wrangler.asia.toml",
        'service = "account-asia"\nentrypoint = "ExecutorIssuer"',
        'service = "account-eu"\nentrypoint = "ExecutorIssuer"',
        "asia        proxy",
    ),
    # The us profile is the one place its backup KEK sits directly above FREE_LICENSE_HMAC_KEY (its vault entry is the _EDGE one, bound under the _STABLE local name).
    (
        "profile",
        ".ci/config/secret-supply.json",
        '        "ACCOUNT_BACKUP_STORE_KEK_US_EDGE > ACCOUNT_BACKUP_STORE_KEK_US_STABLE",\n        "FREE_LICENSE_HMAC_KEY",\n',
        '        "ACCOUNT_BACKUP_STORE_KEK_EU_STABLE",\n        "FREE_LICENSE_HMAC_KEY",\n',
        "us          profile",
    ),
    (
        "bench-jwt-aliased",
        ".ci/config/secret-supply.json",
        '        "ACCOUNT_JWT_SECRET",\n        "ACCOUNT_CONFIG_SERVER_KEY_BENCH',
        (
            '        "ACCOUNT_JWT_SECRET'
            '_DEV > ACCOUNT_JWT_SECRET",\n        "ACCOUNT_CONFIG_SERVER_KEY_BENCH'
        ),
        "bench-eu    profile",
    ),
    (
        "bench-licence-key-bound",
        ".ci/config/secret-supply.json",
        '        "ACCOUNT_JWT_SECRET",\n        "ACCOUNT_CONFIG_SERVER_KEY_BENCH',
        '        "ACCOUNT_JWT_SECRET",\n        "ACCOUNT_ED25519_PRIVATE_KEY",\n        "ACCOUNT_CONFIG_SERVER_KEY_BENCH',
        "bench-eu    profile",
    ),
    (
        "bench-licence-key-aliased",
        ".ci/config/secret-supply.json",
        '        "ACCOUNT_JWT_SECRET",\n        "ACCOUNT_CONFIG_SERVER_KEY_BENCH',
        (
            '        "ACCOUNT_JWT_SECRET",\n        "ACCOUNT_ED25519_PRIVATE_KEY'
            '_DEV > ACCOUNT_ED25519_PRIVATE_KEY",\n        "ACCOUNT_CONFIG_SERVER_KEY_BENCH'
        ),
        "bench-eu    profile",
    ),
    # The eu bench's own `_BENCH_EU` names pass (test_the_real_tree_is_clean); another bench's suffix still fires.
    (
        "bench-other-bench-name",
        ".ci/config/secret-supply.json",
        '"OAUTH_GOOGLE_CLIENT_ID_BENCH_EU > OAUTH_GOOGLE_CLIENT_ID",',
        '"OAUTH_GOOGLE_CLIENT_ID_BENCH_US > OAUTH_GOOGLE_CLIENT_ID",',
        "bench-eu    profile  deploy-bench-eu binds OAUTH_GOOGLE_CLIENT_ID_BENCH_US",
    ),
    (
        "bench-payload",
        ".ci/rediacc_ci/ops/deploy_bench.py",
        '        "ACCOUNT_JWT_SECRET": signing["ACCOUNT_JWT_SECRET"],\n',
        "",
        "bench-eu    profile",
    ),
]


@pytest.mark.parametrize(("rule", "rel", "old", "new", "line"), PLANTS, ids=[p[0] for p in PLANTS])
def test_one_plant_per_class_turns_the_run_red(tmp_path, rule, rel, old, new, line):
    root = _clean(tmp_path)
    _plant(root, rel, old, new)
    result = _gate("--root", str(root))
    assert result.rc == 1, "plant %s: %s" % (rule, result.combined)
    assert line in result.err, "plant %s: %s" % (rule, result.err)


def _detect_cron() -> str:
    text = (ROOT / "private/account/src/services/forensics-detect/index.ts").read_text(
        encoding="utf-8"
    )
    return text.split("FORENSICS_DETECT_CRON = '", 1)[1].split("'", 1)[0]


@pytest.mark.parametrize("stem", STEMS)
def test_every_account_config_schedules_the_crons_the_entry_dispatches_on(stem):
    """4d3b455a.2: the cron-wiring assertion. `scheduled` in cloudflare.ts branches on the hourly, 03:00 and detector strings, so a config that lacks one never runs that duty; the gate's `CRONS` and the entry's own constants must agree, and every toml must carry all three."""
    entry = (ROOT / "private/account/src/entry/cloudflare.ts").read_text(encoding="utf-8")
    assert "controller.cron === FORENSICS_DETECT_CRON" in entry, (
        "scheduled() no longer dispatches the detector cron"
    )
    for const, cron in (
        ("BACKUP_SWEEP_CRON", rco.CRONS[0]),
        ("BACKUP_AUDIT_CRON", rco.CRONS[1]),
    ):
        assert "%s = '%s'" % (const, cron) in entry, const
    assert _detect_cron() == rco.CRONS[2]
    doc = tomllib.loads((ROOT / ("workers/account/wrangler.%s.toml" % stem)).read_text("utf-8"))
    assert doc["triggers"]["crons"] == list(rco.CRONS)


def test_the_enterprise_template_schedules_the_same_crons():
    text = (ROOT / "workers/account/enterprise.template.toml").read_text(encoding="utf-8")
    assert "crons = %s" % json.dumps(list(rco.CRONS)) in text


def test_a_missing_toml_is_no_verdict(tmp_path):
    root = _clean(tmp_path)
    (root / "workers/proxy/wrangler.us.toml").unlink()
    result = _gate("--root", str(root))
    assert result.rc == 2, result.combined
    assert "NO VERDICT" in result.err
    assert "wrangler.us.toml" in result.err


def test_live_without_a_credential_is_unchecked_not_green(tmp_path, monkeypatch):
    for name in ("CLOUDFLARE_API_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL"):
        monkeypatch.delenv(name, raising=False)
    result = _gate("--root", str(_clean(tmp_path)), "--live")
    assert result.rc == 2, result.combined
    assert "UNCHECKED r2" in result.err
    assert "consistent" not in result.out


def test_an_unknown_payload_key_is_a_finding():
    """594bf5b2.1: any payload key no regional Worker gets is a finding, since bench has no bench-only secret."""
    base = sorted({k for k, _var, _src in rco.pusher.KEYS})
    assert not [f for f in rco.check_profiles([], {}, base) if "pushes" in f.message]
    extra = rco.check_profiles([], {}, [*base, "ZZZ_UNKNOWN_KEY"])
    assert [f.message for f in extra if "ZZZ_UNKNOWN_KEY" in f.message]


def test_load_reads_the_other_benches_as_extra_targets():
    """The us and asia benches are not among the four targets but load() reads their tomls, so a drift in them is judged; a dropped extras list would leave the selftest green."""
    inputs, targets, _found = rco.load(ROOT)
    assert [t.id for t in targets] == ["eu", "us", "asia", "bench-eu"]
    assert [t.id for t, _a, _p in inputs.bench_regions] == ["bench-us", "bench-asia"]
    for _t, account, proxy in inputs.bench_regions:
        assert "d1_databases" in account
        assert "containers" in proxy


def _regions_with_d1(d1):
    doc = json.loads((ROOT / rco.REGIONS_REL).read_text(encoding="utf-8"))
    doc["regions"][0]["d1"] = d1
    return doc


def test_a_d1_written_as_a_bare_string_is_a_missing_jurisdiction_key():
    """4d34bc89.2: only a dict d1 was checked for the key; a bare string passed silently."""
    _targets, found = rco.targets_from(_regions_with_d1("account-eu"))
    assert [f for f in found if "d1 carries no jurisdiction key" in f.message]


def test_a_null_or_absent_d1_is_a_missing_jurisdiction_key():
    """1026b842.1: a None d1 value and a row with no d1 at all are the same missing key."""
    _targets, found = rco.targets_from(_regions_with_d1(None))
    assert [f for f in found if "d1 carries no jurisdiction key" in f.message]
    doc = copy.deepcopy(json.loads((ROOT / "regions.json").read_text(encoding="utf-8")))
    doc["regions"][0].pop("d1", None)
    _targets, found = rco.targets_from(doc)
    assert [f for f in found if "d1 carries no jurisdiction key" in f.message]


def test_a_d1_dict_with_the_key_has_no_such_finding():
    """Control: the dict form carrying `jurisdiction` raises no missing-key finding."""
    _targets, found = rco.targets_from(_regions_with_d1({"name": "x", "jurisdiction": None}))
    assert not [f for f in found if "d1 carries no jurisdiction key" in f.message]


# --- the regional benches (PLAN-multi-region-bench.md boxes W1 and W2) ---
# Control first: `test_the_real_tree_is_clean` judges the real inputs clean; each plant changes ONE thing in a deep copy and must add a finding on the named bench and class.


def _judge(inputs: rco.Inputs, targets: list[rco.Target], found: list[rco.Finding]):
    return rco.offline(inputs, targets, found)


def _loaded():
    inputs, targets, found = rco.load(ROOT)
    return inputs, targets, found


def _row(inputs: rco.Inputs, rid: str) -> dict:
    return next(r for r in inputs.regions["regions"] if r["id"] == rid)


def _extra(inputs: rco.Inputs, key: str):
    return next(e for e in inputs.bench_regions if e[0].id == key)


def _new(inputs: rco.Inputs, targets, found, mutate) -> set[tuple[str, str]]:
    base = {(f.target, f.cls) for f in _judge(inputs, targets, found)}
    inputs2 = copy.deepcopy(inputs)
    found2 = list(found)
    out = mutate(inputs2, found2) or found2
    # a regions.json plant is re-derived the way the gate does it
    return {(f.target, f.cls) for f in _judge(inputs2, targets, out)} - base


def _regions_plant(fn):
    def mutate(inputs: rco.Inputs, _found):
        fn(inputs)
        return rco.targets_from(inputs.regions)[1]

    return mutate


def test_the_real_tree_is_clean() -> None:
    inputs, targets, found = _loaded()
    assert _judge(inputs, targets, found) == []
    assert [t.id for t, _a, _p in inputs.bench_regions] == ["bench-us", "bench-asia"]


def test_the_home_bench_target_is_read_from_the_eu_bench_object() -> None:
    inputs, targets, _found = _loaded()
    bench = _row(inputs, "eu")["bench"]
    t = next(t for t in targets if t.id == "bench-eu")
    assert (t.account_worker, t.proxy_worker, t.domain) == (
        bench["workerName"],
        bench["proxyWorkerName"],
        bench["host"],
    )
    assert t.serves == "eu"


@pytest.mark.parametrize("rid", ["us", "asia"])
def test_a_regional_account_serving_another_region_fires(rid: str) -> None:
    inputs, targets, found = _loaded()

    def mutate(i, f):
        _extra(i, "bench-" + rid)[1]["vars"]["REGION"] = "eu"
        return f

    assert ("bench-" + rid, "account") in _new(inputs, targets, found, mutate)


def test_the_us_bench_binding_the_eu_signer_fires() -> None:
    inputs, targets, found = _loaded()

    def mutate(i, f):
        for s in _extra(i, "bench-us")[1]["services"]:
            if s["binding"] == "LICENSE_SIGNER":
                s["service"] = "signer-bench-eu"
        return f

    assert ("bench-us", "account") in _new(inputs, targets, found, mutate)


def test_a_signer_prop_naming_another_region_fires() -> None:
    inputs, targets, found = _loaded()

    def mutate(i, f):
        for s in _extra(i, "bench-asia")[1]["services"]:
            if s["binding"] == "LICENSE_SIGNER":
                s["props"] = {"tier": "shared", "region": "eu"}
        return f

    assert ("bench-asia", "account") in _new(inputs, targets, found, mutate)


def test_a_queue_dataset_or_rate_limit_that_differs_from_the_object_fires() -> None:
    inputs, targets, found = _loaded()

    def queue(i, f):
        _extra(i, "bench-us")[1]["queues"]["producers"][0]["queue"] = "backup-replicate-bench"
        return f

    def dataset(i, f):
        _extra(i, "bench-us")[1]["analytics_engine_datasets"][0]["dataset"] = "telemetry_bench"
        return f

    def limit(i, f):
        _extra(i, "bench-us")[1]["ratelimits"][0]["namespace_id"] = "1104"
        return f

    for mutate in (queue, dataset, limit):
        assert ("bench-us", "account") in _new(inputs, targets, found, mutate)


def test_a_placeholder_id_on_a_deployable_bench_and_a_real_id_on_an_undeployable_one_fire() -> None:
    """Both directions are set by the mutation itself, so the test does not follow which benches regions.json has made deployable."""
    inputs, targets, found = _loaded()
    real = "11111111-2222-3333-4444-555555555555"
    placeholder = proxy_configs.PLACEHOLDER_D1_ID + "-L1"

    def set_state(deployable: bool, database_id: str):
        def mutate(i, f):
            _row(i, "us")["bench"]["deployable"] = deployable
            _extra(i, "bench-us")[1]["d1_databases"][0]["database_id"] = database_id
            return f

        return mutate

    # Controls: a real id on a deployable bench and a placeholder on an undeployable one are the two allowed shapes.
    assert ("bench-us", "account") not in _new(inputs, targets, found, set_state(True, real))
    assert ("bench-us", "account") not in _new(
        inputs, targets, found, set_state(False, placeholder)
    )
    assert ("bench-us", "account") in _new(inputs, targets, found, set_state(True, placeholder))
    assert ("bench-us", "account") in _new(inputs, targets, found, set_state(False, real))


def test_two_placeholders_are_not_a_shared_database_id() -> None:
    """Control: us and asia both carry TO-BE-CREATED-L1 and the real tree is clean; a real id shared with the eu bench is the finding."""
    inputs, targets, found = _loaded()
    assert not [f for f in _judge(inputs, targets, found) if "also" in f.message]

    def shared(i, f):
        eu_id = i.account["bench-eu"]["d1_databases"][0]["database_id"]
        _extra(i, "bench-us")[1]["d1_databases"][0]["database_id"] = eu_id
        _row(i, "us")["bench"]["deployable"] = True
        return f

    new = rco.offline(_mut(inputs, shared), targets, found)
    assert any("also bench-eu's" in f.message for f in new)


def _mut(inputs: rco.Inputs, mutate) -> rco.Inputs:
    inputs2 = copy.deepcopy(inputs)
    mutate(inputs2, [])
    return inputs2


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("host", BENCH_ORIGIN.removeprefix("https://")),
        ("workerName", "account-bench"),
        ("queue", "backup-replicate-bench"),
        ("signerWorkerName", "signer-bench-eu"),
        ("config", "eu-bench"),
    ],
)
def test_a_us_bench_object_off_its_pattern_fires(field: str, value: str) -> None:
    inputs, targets, found = _loaded()
    new = _new(
        inputs,
        targets,
        found,
        _regions_plant(lambda i: _row(i, "us")["bench"].update({field: value})),
    )
    assert ("bench-us", "regions") in new


def test_a_us_bench_placed_away_from_production_us_fires() -> None:
    inputs, targets, found = _loaded()

    def d1_location(i):
        _row(i, "us")["bench"]["d1"]["location"] = "weur"

    def r2_hint(i):
        _row(i, "asia")["bench"]["r2Location"] = "enam"

    def jurisdiction(i):
        _row(i, "us")["bench"]["r2Jurisdiction"] = "eu"

    # Each plant names the one carrier it must fire on, and the other carrier must stay quiet.
    for plant, hit, quiet in (
        (d1_location, "bench-us", "bench-asia"),
        (r2_hint, "bench-asia", "bench-us"),
        (jurisdiction, "bench-us", "bench-asia"),
    ):
        new = _new(inputs, targets, found, _regions_plant(plant))
        assert (hit, "regions") in new
        assert (quiet, "regions") not in new


def test_a_bench_object_missing_a_key_or_sharing_a_rate_limit_fires() -> None:
    inputs, targets, found = _loaded()
    missing = _new(
        inputs, targets, found, _regions_plant(lambda i: _row(i, "us")["bench"].pop("queue"))
    )
    assert ("bench-us", "regions") in missing
    dup = _new(
        inputs,
        targets,
        found,
        _regions_plant(lambda i: _row(i, "asia")["bench"]["rateLimits"].update({"audit": "1105"})),
    )
    assert ("bench-asia", "regions") in dup


def test_the_eu_bench_is_not_held_to_production_eu_placement() -> None:
    """Control for the placement rule: the home bench carries no location hint today and is clean; only the other regions copy production."""
    inputs, targets, found = _loaded()
    assert _row(inputs, "eu")["bench"]["d1"]["location"] is None
    assert _judge(inputs, targets, found) == []


@pytest.mark.parametrize("proxy", [False, True])
def test_a_bench_routing_the_retired_host_fires(proxy: bool) -> None:
    """Control: the retired eu bench hosts are routed by no target, so the extra route is a finding."""
    inputs, targets, found = _loaded()
    extra = RETIRED_PROXY_BENCH_HOST if proxy else RETIRED_BENCH_HOST

    def mutate(i, f):
        entry = _extra(i, "bench-us")
        doc = entry[2] if proxy else entry[1]
        doc["routes"].append({"pattern": extra, "custom_domain": True})
        return f

    assert ("bench-us", "proxy" if proxy else "account") in _new(inputs, targets, found, mutate)


def test_a_binding_of_one_target_is_required_there_and_a_finding_elsewhere() -> None:
    """LEGAL_SITE belongs to the one bench with a website of its own (TARGET_SERVICES)."""
    inputs, targets, _found = _loaded()
    by_id = {t.id: t for t in targets}
    ref = rco.account_shape(inputs.account["eu"])

    def named(target: str, doc: dict) -> bool:
        return any("LEGAL_SITE" in str(f) for f in rco.check_account(by_id[target], doc, ref))

    bench, eu = inputs.account["bench-eu"], inputs.account["eu"]
    assert not named("bench-eu", bench)
    left = [b for b in bench["services"] if b["binding"] != "LEGAL_SITE"]
    assert named("bench-eu", {**bench, "services": left})
    more = [*eu["services"], {"binding": "LEGAL_SITE", "service": "www"}]
    assert named("eu", {**eu, "services": more})
