"""reset_bench `--region` (agent/plans/PLAN-multi-region-bench.md W3): a wipe names its region, reads that region's config, asks that region's confirmation phrase, and is stopped only by a subscription declared in that region."""

from __future__ import annotations

import pathlib
import tempfile
import types

import pytest

from rediacc_ci.ops import bench_preflight, bench_production, config_blob_audit, reset_bench
from rediacc_ci.ops.reset_bench import R2Credentials as RealR2Credentials

SUB = "33333333-3333-4333-8333-333333333333"
NAMES = bench_preflight.BenchNames("account-bench-us", "id-us", "configs-bench-us", "", "b", "")
# An armed declaration that stops neither eu nor us: an empty one refuses every wipe (fail closed).
ARMED = [bench_production.Protected(SUB, "m", "armed for the test", "asia")]
# The partial-wipe markers a wipe writes and clears, kept off the real checkout's cache.
MARKERS = tempfile.TemporaryDirectory(prefix="reset-bench-markers-")


def _auth() -> types.SimpleNamespace:
    return types.SimpleNamespace(headers={})


class CredentialReadError(Exception):
    """Raised by a seam that would read or mint a credential."""


def _world(monkeypatch, declared, asked):
    monkeypatch.setattr(bench_production, "load", lambda *_a: declared)
    monkeypatch.setattr(reset_bench.shutil, "which", lambda _c: "/usr/bin/true")
    monkeypatch.setattr(reset_bench, "_reexec_under_profile", lambda _a: None)
    monkeypatch.setattr(reset_bench.cf_auth, "resolve", lambda _a: _auth())
    monkeypatch.setattr(reset_bench.cf_auth, "wrangler_env", lambda *_a, **_k: {})
    monkeypatch.setattr(reset_bench.cf_auth, "await_propagation", lambda _a: None)
    monkeypatch.setattr(reset_bench.cf_auth, "self_destruct", lambda _a: None)
    monkeypatch.setattr(
        reset_bench, "_names", lambda region="eu": asked.append(("names", region)) or NAMES
    )

    class Creds:
        bucket = "configs-bench-us"
        audit_bucket = "audit-bench-us"

        def __init__(self, region="eu"):
            self.region = region
            asked.append(("creds", region))

        def audit(self):
            other = Creds(self.region)
            other.bucket = self.audit_bucket
            return other

        def missing(self):
            return []

    monkeypatch.setattr(reset_bench, "R2Credentials", Creds)
    monkeypatch.setattr(
        reset_bench, "_wipe_d1", lambda _a, _e, region="eu": asked.append(("wipe_d1", region))
    )
    monkeypatch.setattr(reset_bench, "_wipe_r2", lambda c, *_a: asked.append(("wipe_r2", c.bucket)))
    monkeypatch.setattr(reset_bench, "_rows", lambda _a, _s, _region="eu": [])
    monkeypatch.setattr(config_blob_audit, "marker_root", lambda: pathlib.Path(MARKERS.name))
    monkeypatch.setattr(
        reset_bench,
        "_audit_after_wipe",
        lambda _a, _r, region: (asked.append(("audit", region)), 0)[1],
    )


def test_a_wipe_empties_the_config_bucket_and_the_audit_bucket(monkeypatch):
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    assert reset_bench.main(["--region", "us", "--yes"]) == 0
    assert [step for step in asked if step[0] == "wipe_r2"] == [
        ("wipe_r2", "configs-bench-us"),
        ("wipe_r2", "audit-bench-us"),
    ]


def test_a_config_without_an_audit_binding_says_no_audit_bucket_was_wiped(monkeypatch):
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    monkeypatch.setattr(reset_bench.R2Credentials, "audit_bucket", "", raising=False)
    warned: list[str] = []
    monkeypatch.setattr(reset_bench.log, "warn", lambda m, *_a: warned.append(m))
    assert reset_bench.main(["--region", "us", "--yes"]) == 0
    assert [step for step in asked if step[0] == "wipe_r2"] == [("wipe_r2", "configs-bench-us")]
    assert any("AUDIT_BUCKET" in m and "no audit bucket was wiped" in m for m in warned)


def test_the_confirmation_phrase_names_every_region():
    assert reset_bench.confirmation() == "wipe bench-eu"
    assert reset_bench.confirmation("eu") == "wipe bench-eu"
    assert reset_bench.confirmation("us") == "wipe bench-us"


def test_a_us_wipe_reads_the_us_config_and_asks_the_us_phrase(monkeypatch):
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    monkeypatch.setattr("builtins.input", lambda: "wipe bench-eu")
    assert reset_bench.main(["--region", "us"]) == 1
    assert ("wipe_d1", "us") not in asked
    monkeypatch.setattr("builtins.input", lambda: "wipe bench-us")
    assert reset_bench.main(["--region", "us"]) == 0
    for step in (("names", "us"), ("creds", "us"), ("wipe_d1", "us")):
        assert step in asked


def test_the_default_region_asks_its_own_suffixed_phrase(monkeypatch):
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    monkeypatch.setattr("builtins.input", lambda: "wipe bench")
    assert reset_bench.main([]) == 1
    assert ("wipe_d1", "eu") not in asked
    monkeypatch.setattr("builtins.input", lambda: "wipe bench-eu")
    assert reset_bench.main([]) == 0
    assert ("wipe_d1", "eu") in asked


def test_a_us_declaration_stops_the_us_wipe_and_not_the_eu_one(monkeypatch):
    asked: list[tuple] = []
    declared = [bench_production.Protected(SUB, "hostinger", "backups", "us")]
    _world(monkeypatch, declared, asked)
    assert reset_bench.main(["--region", "us", "--yes"]) == bench_production.REFUSAL_EXIT
    assert asked == []
    # control: the same declaration leaves an eu wipe alone
    assert reset_bench.main(["--yes"]) == 0
    assert ("wipe_d1", "eu") in asked


@pytest.mark.parametrize("argv", [["--region", "all"], ["--region", "mars"], ["--region"]])
def test_an_unknown_or_missing_region_exits_2_before_anything(monkeypatch, argv):
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    assert reset_bench.main([*argv, "--yes"]) == 2
    assert asked == []


def test_a_missing_wipe_pair_refuses_before_any_wipe(monkeypatch):
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    # Review 7b8d4333.2: the base is the class imported at module load (line 10), never the Creds fake `_world` just patched in, so Unbound runs the real constructor.
    assert RealR2Credentials is not reset_bench.R2Credentials
    assert RealR2Credentials.__module__ == reset_bench.__name__

    class Unbound(RealR2Credentials):
        def __init__(self, region: str = "eu") -> None:
            monkeypatch.delenv("BENCH_WIPE_R2_ACCESS_KEY_ID", raising=False)
            monkeypatch.delenv("BENCH_WIPE_R2_SECRET_ACCESS_KEY", raising=False)
            monkeypatch.setenv("CLOUDFLARE_R2_ENDPOINT", "https://abc.r2.cloudflarestorage.com")
            super().__init__(region)
            self.bucket = self.bucket or "configs-bench-us"

    monkeypatch.setattr(reset_bench, "R2Credentials", Unbound)
    messages: list[str] = []
    monkeypatch.setattr(reset_bench.log, "error", lambda m, *_a: messages.append(m))
    assert reset_bench.main(["--region", "us", "--yes"]) == 1
    assert not any(step[0] in ("wipe_d1", "wipe_r2") for step in asked)
    assert any("BENCH_WIPE_R2_ACCESS_KEY_ID" in m and "nothing was wiped" in m for m in messages)


def test_the_help_names_the_region_flag():
    assert "--region" in reset_bench.HELP
