"""`rediacc_ci.ops.bao_policies`: the live OpenBao ACL policies against the ones `bao_map` renders, read (`check`) and brought to the committed text (`apply`).

The store is an in-memory fake behind `bao_client.request`, so nothing here reaches https://bao.rediacc.io: BAO_ADDR points at a closed loopback port and BAO_ENV_ROOT at a scratch map whose policies the real renderer produces.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from rediacc_ci.core import bao_env
from rediacc_ci.ops import bao_policies
from rediacc_ci.quality import bao_map

ACTION_DIR = Path(__file__).resolve().parents[3] / ".github" / "actions" / "bao-secrets"

MAP = {
    "addr": "http://127.0.0.1:9",
    "secrets": {"A": "ci/deploy/A"},
    "scopes": {
        "ci/pr-safe/": {
            "read": ["pr-safe", "release", "local-release"],
            "write": ["local-release"],
        },
        "ci/deploy/": {"read": ["release", "local-release"], "write": ["local-release"]},
    },
    "grants": [],
    "local_tokens": {
        "release": {"file": "bao-release-token", "policy": "local-release"},
        "pr": {"file": "bao-pr-token", "policy": "pr-safe"},
    },
}


def _tok(label: str) -> str:
    return "hvs." + (label * 30)[:30]


TOKENS = {"admin": _tok("a"), "release": _tok("r"), "pr": _tok("p"), "root": _tok("o")}


class FakeBao:
    """ACL policies and token bindings; `request` mimics the sys/policies/acl and lookup-self calls."""

    def __init__(self, policies: dict[str, str], bindings: dict[str, list[str]]) -> None:
        self.policies = dict(policies)
        self.bindings = dict(bindings)
        self.writers: set[str] = {TOKENS["root"]}
        self.calls: list[tuple[str, str]] = []

    def request(self, method, url, *, token="", body=None, **_kw):
        path = url.split("/v1/", 1)[1]
        self.calls.append((method, path))
        bc = bao_env.client()
        if path == "auth/token/lookup-self":
            if token not in self.bindings:
                raise bc.BaoError("denied", bc.CREDENTIAL)
            return {"data": {"policies": self.bindings[token]}}
        if path == "sys/policies/acl" and method == "LIST":
            return {"data": {"keys": sorted(self.policies)}}
        if path.startswith("sys/policies/acl/"):
            name = path.rsplit("/", 1)[1]
            if method == "GET":
                if name not in self.policies:
                    raise bc.BaoError("absent", bc.ABSENT)
                return {"data": {"name": name, "policy": self.policies[name]}}
            if method == "PUT":
                if token not in self.writers:
                    raise bc.BaoError("permission denied", bc.CREDENTIAL)
                self.policies[name] = body["policy"]
                return {}
        raise AssertionError("unexpected call %s %s" % (method, path))


def _rendered() -> dict[str, str]:
    return {
        rel.split("/", 1)[1][: -len(".hcl")]: text
        for rel, text in bao_map.render_policy_files(MAP).items()
        if rel.startswith("policies/")
    }


@pytest.fixture
def rig(tmp_path, monkeypatch):
    cfg = tmp_path / "xdg" / "rediacc"
    cfg.mkdir(parents=True, mode=0o700)
    root = tmp_path / "root"
    (root / ".ci" / "config").mkdir(parents=True)
    (root / ".ci" / "config" / "bao-secret-map.json").write_text(json.dumps(MAP))
    for kind in ("admin", "release", "pr"):
        f = cfg / ("bao-%s-token" % kind)
        f.write_text(TOKENS[kind] + "\n")
        f.chmod(0o600)
    init = cfg / "bao-init.json"
    init.write_text(json.dumps({"root_token": TOKENS["root"], "keys": []}))
    init.chmod(0o600)
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "xdg"))
    monkeypatch.setenv("BAO_ENV_ROOT", str(root))
    monkeypatch.setenv("BAO_ACTION_DIR", str(ACTION_DIR))
    monkeypatch.setenv("BAO_ADDR", "http://127.0.0.1:9")
    monkeypatch.setenv("BAO_RETRY_DELAYS", "0")
    in_sync = dict(_rendered())
    in_sync.update(
        {"root": "", "default": 'path "auth/token/lookup-self" {\n  capabilities = ["read"]\n}\n'}
    )
    fake = FakeBao(
        in_sync,
        {
            TOKENS["admin"]: ["default", "local-admin"],
            TOKENS["release"]: ["default", "local-release"],
            TOKENS["pr"]: ["default", "pr-safe"],
        },
    )
    monkeypatch.setattr(bao_env.client(), "request", fake.request)
    return fake, cfg


def _no_token(text: str) -> None:
    for token in TOKENS.values():
        assert token not in text


def test_parse_reads_path_blocks_regardless_of_comments_and_layout():
    text = '# c\npath "ci/data/x/*" {\n  capabilities = ["read", "list"]\n}\npath "a" { capabilities = ["update"] }\n'
    assert bao_policies.parse_policy(text) == {
        "ci/data/x/*": (frozenset({"read", "list"}), ""),
        "a": (frozenset({"update"}), ""),
    }


def test_check_is_green_when_the_live_store_holds_the_rendered_policies(rig, capsys):
    fake, _ = rig
    assert bao_policies.main(["check"]) == 0
    out = capsys.readouterr()
    assert "in sync" in out.out
    assert not any(m == "PUT" for m, _ in fake.calls)


def test_check_names_the_drift_of_a_stale_policy_and_exits_1(rig, capsys):
    fake, _ = rig
    fake.policies["release"] = (
        'path "ci/data/release/*" {\n  capabilities = ["read"]\n}\n'
        'path "ci/data/pr-safe/*" {\n  capabilities = ["read"]\n}\n'
    )
    assert bao_policies.main(["check"]) == 1
    out = capsys.readouterr().out
    assert "policy release: differs" in out
    assert "- ci/data/release/* [read]" in out
    assert "+ ci/data/deploy/* [read]" in out
    _no_token(out)


def test_check_names_a_missing_policy_an_unrendered_one_and_a_token_bound_to_the_wrong_policy(
    rig, capsys
):
    fake, _ = rig
    del fake.policies["local-release"]
    fake.policies["admin"] = 'path "ci/*" {\n  capabilities = ["read"]\n}\n'
    fake.bindings[TOKENS["release"]] = ["default", "release"]
    assert bao_policies.main(["check"]) == 1
    out = capsys.readouterr().out
    assert "policy local-release: absent from the live store" in out
    assert "policy admin: live only" in out
    assert "token release: carries release, the map says local-release" in out
    _no_token(out)


def test_capabilities_order_and_comments_are_not_drift(rig):
    fake, _ = rig
    fake.policies["pr-safe"] = '# live copy\npath "ci/data/pr-safe/*" { capabilities = ["read"] }\n'
    assert bao_policies.main(["check"]) == 0


def test_apply_writes_only_the_differing_policies_with_the_root_token_and_reads_them_back(
    rig, capsys
):
    fake, _ = rig
    fake.policies["release"] = 'path "ci/data/release/*" {\n  capabilities = ["read"]\n}\n'
    del fake.policies["local-release"]
    fake.policies["admin"] = 'path "ci/*" {\n  capabilities = ["read"]\n}\n'
    assert bao_policies.main(["apply", "--as", "root"]) == 0
    out = capsys.readouterr().out
    puts = sorted(p for m, p in fake.calls if m == "PUT")
    assert puts == ["sys/policies/acl/local-release", "sys/policies/acl/release"]
    rendered = _rendered()
    assert fake.policies["release"] == rendered["release"]
    assert fake.policies["local-release"] == rendered["local-release"]
    # A live-only policy is reported, never rewritten or deleted.
    assert fake.policies["admin"] == 'path "ci/*" {\n  capabilities = ["read"]\n}\n'
    assert "applied release" in out
    assert "applied local-release" in out
    _no_token(out)


def test_apply_dry_run_writes_nothing(rig, capsys):
    fake, _ = rig
    fake.policies["release"] = 'path "ci/data/release/*" {\n  capabilities = ["read"]\n}\n'
    assert bao_policies.main(["apply", "--as", "root", "--dry-run"]) == 1
    assert not any(m == "PUT" for m, _ in fake.calls)
    assert "would apply release" in capsys.readouterr().out


def test_apply_with_a_token_that_cannot_write_policies_is_a_refusal_naming_the_policy(rig, capsys):
    fake, _ = rig
    fake.policies["release"] = 'path "ci/data/release/*" {\n  capabilities = ["read"]\n}\n'
    assert bao_policies.main(["apply"]) == 1
    cap = capsys.readouterr()
    assert "release" in cap.err
    assert "credential" in cap.err
    _no_token(cap.out + cap.err)


def test_apply_never_writes_root_or_default(rig):
    _fake, _ = rig
    assert "root" not in bao_policies.managed(bao_env.load_map())
    assert "default" not in bao_policies.managed(bao_env.load_map())


def test_a_wide_root_token_file_is_refused(rig, capsys):
    fake, cfg = rig
    fake.policies["release"] = ""
    (cfg / "bao-init.json").chmod(0o644)
    assert bao_policies.main(["apply", "--as", "root"]) == 2
    assert "mode" in capsys.readouterr().err
    assert not any(m == "PUT" for m, _ in fake.calls)


def test_a_token_on_argv_is_refused_before_any_call(rig, capsys):
    fake, _ = rig
    assert bao_policies.main(["check", TOKENS["admin"]]) == 2
    assert fake.calls == []
    _no_token(capsys.readouterr().err)
