"""`deploy_ai_costs`: the Worker that tells a company what its AI calls cost is deployed without an address, with its token as a secret alone, and never without it. wrangler is a recording fake."""

from __future__ import annotations

import json
import pathlib
import shutil

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import deploy_ai_costs as dac
from rediacc_ci.deploy import deploy_proxy, proxy_configs
from rediacc_ci.housekeeping import cf_inventory

ROOT = paths.repo_root()
REGIONS = proxy_configs.load_regions(ROOT)
TEMPLATE = ROOT.joinpath(*proxy_configs.PROXY_REL) / dac.TEMPLATE
VERSION = "11111111-2222-4333-8444-555555555555"
SECRET = "logs-token-value"


def rendered(region: str = "eu", bench: bool = False) -> str:
    return dac.render(TEMPLATE.read_text(encoding="utf-8"), dac.values(region, bench, REGIONS))


@pytest.mark.parametrize(
    ("target", "worker", "gateway"),
    [
        ("eu", "ai-costs-eu", "rediacc-eu"),
        ("asia", "ai-costs-asia", "rediacc-asia"),
        ("bench-eu", "ai-costs-bench-eu", "rediacc-bench"),
        ("bench-us", "ai-costs-bench-us", "rediacc-bench"),
    ],
)
def test_each_region_and_bench_has_one_that_reads_the_gateway_its_companies_call(
    target, worker, gateway
):
    region, bench = dac.targets(REGIONS)[target]
    text = rendered(region, bench)
    assert dac.refusals(text, region, bench) == []
    assert 'name = "%s"' % worker in text
    assert 'AI_GATEWAY_ID = "%s"' % gateway in text


@pytest.mark.parametrize(
    ("old", "new", "said"),
    [
        ("workers_dev = false", "workers_dev = true", "public address"),
        ("workers_dev = false\n", "", "public address"),
        ("preview_urls = false", "preview_urls = true", "public address"),
        ("[vars]", 'routes = ["x.example/*"]\n[vars]', "routes is set"),
        ("[vars]", '[env.x]\nname = "y"\n[vars]', "env is set"),
        ("[vars]", '[[services]]\nbinding = "X"\nservice = "y"\n[vars]', "services is set"),
        ("[vars]", '[vars]\nAI_GATEWAY_LOGS_TOKEN = "x"', "a secret only"),
        ('AI_GATEWAY_ID = "rediacc-eu"', 'AI_GATEWAY_ID = "rediacc-us"', "vars is"),
        ('name = "ai-costs-eu"', 'name = "ai-costs-us"', "name is"),
        ('name = "ai-costs-eu"', 'name = "@@WORKER@@"', "left unfilled"),
        ("\npersist = false", "\npersist = true", "not kept at Cloudflare"),
    ],
)
def test_a_config_with_an_address_a_binding_or_the_token_is_refused(old, new, said):
    text = rendered()
    assert old in text
    reasons = dac.refusals(text.replace(old, new, 1), "eu", False)
    assert any(said in reason for reason in reasons), reasons


@pytest.fixture
def tree(tmp_path, monkeypatch):
    base = tmp_path.joinpath(*proxy_configs.PROXY_REL)
    base.mkdir(parents=True)
    shutil.copy2(ROOT / proxy_configs.REGIONS_REL, tmp_path / proxy_configs.REGIONS_REL)
    shutil.copy2(TEMPLATE, base / dac.TEMPLATE)
    monkeypatch.setattr(dac.paths, "repo_root", lambda: tmp_path)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "cf")
    monkeypatch.setenv(dac.LOGS_ENV, SECRET)
    return tmp_path


class Wrangler:
    """The two wrangler calls of a deploy: `live` is what the deployments list names afterwards."""

    def __init__(self, monkeypatch, *, rc: int = 0, live: str = VERSION):
        self.rc, self.live = rc, live
        self.argv: list[str] = []
        self.uploaded: dict = {}
        self.claimed: list[tuple[str, str]] = []
        monkeypatch.setattr(deploy_proxy, "_run_tee", self.deploy)
        monkeypatch.setattr(
            deploy_proxy, "deployed_version", lambda _config: self.live if self.argv else None
        )
        monkeypatch.setattr(
            cf_inventory,
            "claim_for",
            lambda kind, name, _claim: self.claimed.append((kind, name)),
        )

    def deploy(self, argv, merge_stderr=False):
        del merge_stderr
        self.argv = argv
        path = pathlib.Path(argv[argv.index("--secrets-file") + 1])
        self.uploaded = json.loads(path.read_text(encoding="utf-8"))
        return self.rc, "Current Version ID: %s\n" % VERSION


def test_a_deploy_uploads_the_token_as_a_secret_and_proves_the_version(tree, monkeypatch, capsys):
    fake = Wrangler(monkeypatch)
    record = tree / "record.json"
    assert dac.main(["--target", "bench-eu", "--record", str(record)]) == 0
    assert fake.uploaded == {dac.LOGS_ENV: SECRET}
    assert fake.claimed == [("script", "ai-costs-bench-eu")]
    assert fake.argv[-1] == ".generated/ai-costs.bench-eu.toml"
    written = json.loads(record.read_text(encoding="utf-8"))
    assert (written["worker"], written["version_id"]) == ("ai-costs-bench-eu", VERSION)
    out = capsys.readouterr()
    config = (tree / "workers" / "proxy" / fake.argv[-1]).read_text(encoding="utf-8")
    for text in (" ".join(fake.argv), out.out, out.err, config, record.read_text()):
        assert SECRET not in text


@pytest.mark.parametrize("missing", [dac.LOGS_ENV, "CLOUDFLARE_API_TOKEN"])
def test_nothing_is_deployed_without_its_secrets(tree, monkeypatch, capsys, missing):
    del tree
    fake = Wrangler(monkeypatch)
    monkeypatch.setenv(missing, "")
    assert dac.main(["--target", "eu"]) == 1
    assert "%s is not set" % missing in capsys.readouterr().err
    assert (fake.argv, fake.claimed) == ([], [])


@pytest.mark.parametrize("fault", [{"rc": 3}, {"live": "another"}])
def test_a_deploy_that_failed_or_is_not_live_is_red(tree, monkeypatch, fault):
    del tree
    Wrangler(monkeypatch, **fault)
    assert dac.main(["--target", "eu"]) != 0


def test_an_unknown_target_is_refused(tree, capsys):
    del tree
    assert dac.main(["--target", "bench"]) == 1
    assert "--target bench is not one of" in capsys.readouterr().err
