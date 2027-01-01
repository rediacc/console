"""The bench target of `rediacc_ci.deploy.deploy_www`: the bench www Worker's own config, argv and record target.

The production lane (no `--target`) is pinned by `test_deploy_deploy_www.py`; these cases pin only what `--target bench` adds.
"""

from __future__ import annotations

import tomllib
import typing
from typing import Any, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import deploy_www as port
from rediacc_ci.well_known import WWW_BENCH_HOST

if typing.TYPE_CHECKING:
    import pathlib
import types

ROOT = paths.repo_root()
BENCH_TOML = ROOT / "workers" / "www" / "wrangler.bench-eu.toml"


def test_bench_config_names_its_own_worker_and_host() -> None:
    cfg = tomllib.loads(BENCH_TOML.read_text(encoding="utf-8"))
    prod = tomllib.loads((ROOT / "workers" / "www" / "wrangler.toml").read_text(encoding="utf-8"))
    assert cfg["name"] == "www-bench" != prod["name"]
    assert cfg["routes"] == [{"pattern": WWW_BENCH_HOST, "custom_domain": True}]
    assert cfg["assets"] == prod["assets"]
    assert cfg["main"] == prod["main"]
    assert cfg["services"] == [{"binding": "ACCOUNT", "service": "account-bench"}]
    # Never the production lookup namespace or its rate-limit namespace.
    assert "id" not in cfg["kv_namespaces"][0]
    assert cfg["ratelimits"][0]["namespace_id"] != prod["ratelimits"][0]["namespace_id"]


def test_bench_host_collides_with_no_other_bench_route() -> None:
    mine = tomllib.loads(BENCH_TOML.read_text(encoding="utf-8"))["routes"][0]["pattern"]
    for other in ("account", "proxy", "mcp"):
        cfg = tomllib.loads(
            (ROOT / "workers" / other / "wrangler.bench-eu.toml").read_text(encoding="utf-8")
        )
        assert mine not in [r["pattern"] for r in cfg["routes"]]


def test_deploy_and_pepper_argv_carry_the_bench_config_only_when_asked() -> None:
    assert port.production_deploy_argv() == [*port.wrangler.ARGV, "deploy"]
    assert port.production_deploy_argv(port.BENCH_CONFIG)[-2:] == [
        "--config",
        "wrangler.bench-eu.toml",
    ]
    assert "--config" not in port.pepper_put_argv()
    assert port.pepper_put_argv(port.BENCH_CONFIG)[-2:] == ["--config", "wrangler.bench-eu.toml"]


def _fixture(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, calls: list) -> None:
    worker = tmp_path / "workers" / "www"
    (worker / "node_modules").mkdir(parents=True)
    (worker / "wrangler.toml").write_text('name = "www"\n', encoding="utf-8")
    (worker / "wrangler.bench-eu.toml").write_text('name = "www-bench"\n', encoding="utf-8")
    monkeypatch.setattr(port.common, "repo_root", lambda: tmp_path)
    monkeypatch.setattr(port.common, "require_cmd", lambda _name: None)
    monkeypatch.setattr(port, "www_sitekey_refusal", lambda *_: None)
    monkeypatch.setattr(port.legal_notice, "site_refusal", lambda _root: None)
    monkeypatch.setattr(port, "_run", lambda argv: cast("Any", calls).append(("run", argv)) or 0)
    monkeypatch.setattr(
        port, "_push_pepper", lambda config=None: cast("Any", calls).append(("pepper", config)) or 0
    )

    def record(_cwd, config, target, fn):
        calls.append(("record", config, target))
        return fn()

    monkeypatch.setattr(port.deploy_record, "record_www_deploy", record)
    monkeypatch.setattr(port, "bench_built_identity", lambda _root: {"inputs": "built"})
    monkeypatch.setattr(
        port,
        "_record_bench",
        lambda _root, _dir, config, built: (
            cast("Any", calls).append(("live-record", config, built)) or 0
        ),
    )
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "tok-fixture")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acct-fixture")
    monkeypatch.chdir(tmp_path)


def test_target_bench_deploys_the_bench_config_and_records_www_bench(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list = []
    _fixture(tmp_path, monkeypatch, calls)
    assert port.main(["--target", "bench"]) == 0
    assert calls[0] == ("record", "wrangler.bench-eu.toml", "www-bench")
    assert ("run", port.production_deploy_argv("wrangler.bench-eu.toml")) in calls
    assert ("pepper", "wrangler.bench-eu.toml") in calls
    assert calls[-1] == ("live-record", "wrangler.bench-eu.toml", {"inputs": "built"}), (
        "the live-proof record is written after the deploy and the pepper push"
    )


def test_a_failed_bench_deploy_writes_no_live_proof_record(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list = []
    _fixture(tmp_path, monkeypatch, calls)
    monkeypatch.setattr(port, "_run", lambda _argv: 7)
    assert port.main(["--target", "bench"]) == 7
    assert not any(c[0] == "live-record" for c in calls)


def test_production_deploy_writes_no_live_proof_record(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list = []
    _fixture(tmp_path, monkeypatch, calls)
    assert port.main([]) == 0
    assert not any(c[0] == "live-record" for c in calls)


def test_the_live_proof_record_carries_the_serving_version_and_the_built_identity(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    built = {"head": "h" * 40, "inputs": "i1", "dirty": False, "worktree_inputs": "w1"}
    monkeypatch.setattr(port, "bench_built_identity", lambda _root: dict(built))
    record = port.record_bench_version(tmp_path, port.BENCH_CONFIG, built, "ABCD-1", "www-bench")
    on_disk = __import__("json").loads(
        tmp_path.joinpath(*port.BENCH_VERSION_RECORD).read_text(encoding="utf-8")
    )
    assert on_disk == record
    assert record["version_id"] == "abcd-1"
    assert record["worker"] == "www-bench"
    assert record["head"] == "h" * 40
    assert "worktree_inputs" not in record


def test_a_www_input_that_moved_during_the_deploy_writes_no_record(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    built = {"head": "h" * 40, "inputs": "i1", "worktree_inputs": "w1"}
    monkeypatch.setattr(port, "bench_built_identity", lambda _root: {**built, "inputs": "i2"})
    with pytest.raises(RuntimeError, match="moved during the deploy"):
        port.record_bench_version(tmp_path, port.BENCH_CONFIG, built, "abcd-1", "www-bench")
    assert not tmp_path.joinpath(*port.BENCH_VERSION_RECORD).exists()


def test_no_target_still_deploys_production_with_no_config_flag(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list = []
    _fixture(tmp_path, monkeypatch, calls)
    assert port.main([]) == 0
    assert calls[0] == ("record", "wrangler.toml", "www-stable")
    assert ("run", [*port.wrangler.ARGV, "deploy"]) in calls


def test_a_legal_change_without_its_notice_stops_production_and_not_bench(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list = []
    _fixture(tmp_path, monkeypatch, calls)
    monkeypatch.setattr(port.legal_notice, "site_refusal", lambda _root: "too early")
    assert port.main([]) == 1
    assert calls == []
    assert port.main(["--target", "bench"]) == 0


@pytest.mark.parametrize("args", [["--target", "stable"], ["--target", "bench", "--name", "pr-1"]])
def test_other_targets_and_target_with_name_are_refused_before_any_deploy(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, args: list[str]
) -> None:
    calls: list = []
    _fixture(tmp_path, monkeypatch, calls)
    assert port.main(args) == 2
    assert calls == []


def test_bench_pepper_is_never_the_production_value(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list = []
    monkeypatch.setenv("ENTERPRISE_LOOKUP_PEPPER", "prod-pepper-sentinel")
    monkeypatch.setattr(port.log, "step", lambda *_: None)

    def fake_run(argv, **kw):
        sent.append((argv, kw.get("input")))
        return types.SimpleNamespace(returncode=0)

    monkeypatch.setattr(port.subprocess, "run", fake_run)
    assert port._push_pepper(port.BENCH_CONFIG) == 0
    assert port._push_pepper(None) == 0
    (bench_argv, bench_value), (_prod_argv, prod_value) = sent
    assert bench_argv[-2:] == ["--config", "wrangler.bench-eu.toml"]
    assert bench_value != b"prod-pepper-sentinel"
    assert len(bench_value) == 64
    assert prod_value == b"prod-pepper-sentinel"
