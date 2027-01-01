"""`scripts/dev/bao-rotate.py`: renews or re-mints the three local periodic OpenBao tokens, never printing one and never putting one on argv.

The store is an in-memory fake behind `bao_client.request`, so nothing here reaches https://bao.rediacc.io: BAO_ADDR points at a closed loopback port and BAO_ENV_ROOT at a scratch map.
"""

from __future__ import annotations

import importlib.util
import json
import os
import stat
from pathlib import Path

import pytest

from rediacc_ci.core import bao_env

SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "dev" / "bao-rotate.py"
PERIOD = 768 * 3600
POLICY = {"release": "local-release", "admin": "local-admin", "pr": "pr-safe"}
LOCAL_TOKENS = {
    kind: {"file": "bao-%s-token" % kind, "policy": policy} for kind, policy in POLICY.items()
}


def _tok(label: str) -> str:
    return "hvs." + (label * 30)[:30]


class FakeBao:
    """Tokens the fake store honours; `request` mimics the four auth/token verbs the script uses."""

    def __init__(self) -> None:
        self.live: dict[str, dict] = {}
        self.calls: list[tuple[str, str, str]] = []
        self.minted = 0
        self.lookup_policies: list[str] | None = None
        self.lookup_period: int | None = None
        self.mint_forbidden = False

    def add(self, token: str, kind: str) -> None:
        self.live[token] = {"policies": [POLICY[kind]], "period": PERIOD}

    def request(self, method, url, *, token="", body=None, **_kw):
        path = url.split("/v1/", 1)[1]
        self.calls.append((method, path, token))
        bc = bao_env.client()
        if path == "auth/token/create-orphan":
            if self.mint_forbidden or token not in self.live:
                raise bc.BaoError("denied", bc.CREDENTIAL)
            self.minted += 1
            fresh = _tok(chr(ord("u") + self.minted))
            self.live[fresh] = {"policies": body["policies"], "period": PERIOD}
            return {"auth": {"client_token": fresh}}
        if token not in self.live:
            raise bc.BaoError("denied", bc.CREDENTIAL)
        if path == "auth/token/renew-self":
            return {"auth": {"client_token": token}}
        if path == "auth/token/revoke-self":
            del self.live[token]
            return {}
        if path == "auth/token/lookup-self":
            info = dict(self.live[token])
            if self.lookup_policies is not None:
                info["policies"] = self.lookup_policies
            if self.lookup_period is not None:
                info["period"] = self.lookup_period
            return {"data": info}
        raise AssertionError("unexpected call %s %s" % (method, path))


@pytest.fixture
def rig(tmp_path, monkeypatch):
    cfg = tmp_path / "xdg" / "rediacc"
    cfg.mkdir(parents=True, mode=0o700)
    (tmp_path / "xdg").chmod(0o755)
    root = tmp_path / "root"
    (root / ".ci" / "config").mkdir(parents=True)
    (root / ".ci" / "config" / "bao-secret-map.json").write_text(
        json.dumps(
            {
                "addr": "http://127.0.0.1:9",
                "secrets": {"A": "ci/main/A"},
                "local_tokens": LOCAL_TOKENS,
            }
        )
    )
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "xdg"))
    monkeypatch.setenv("BAO_ENV_ROOT", str(root))
    monkeypatch.setenv(
        "BAO_ACTION_DIR", str(SCRIPT.parents[2] / ".github" / "actions" / "bao-secrets")
    )
    monkeypatch.setenv("BAO_ADDR", "http://127.0.0.1:9")
    monkeypatch.setenv("BAO_RETRY_DELAYS", "0")
    fake = FakeBao()
    for kind in POLICY:
        token = _tok(kind[0])
        fake.add(token, kind)
        f = cfg / ("bao-%s-token" % kind)
        f.write_text(token + "\n")
        f.chmod(0o600)
    monkeypatch.setattr(bao_env.client(), "request", fake.request)
    spec = importlib.util.spec_from_file_location("bao_rotate_under_test", SCRIPT)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod, fake, cfg


def _file(cfg: Path, kind: str) -> str:
    return (cfg / ("bao-%s-token" % kind)).read_text().strip()


def test_a_live_token_is_renewed_with_itself_and_its_file_is_not_rewritten(rig, capsys):
    mod, fake, cfg = rig
    before = {k: (cfg / ("bao-%s-token" % k)).stat().st_ino for k in POLICY}
    assert mod.main([]) == 0
    out = capsys.readouterr()
    assert out.out.splitlines() == ["release renewed", "pr renewed", "admin renewed"]
    assert [c[1] for c in fake.calls] == ["auth/token/renew-self"] * 3
    assert {c[2] for c in fake.calls} == {_tok("r"), _tok("a"), _tok("p")}
    assert fake.minted == 0
    assert before == {k: (cfg / ("bao-%s-token" % k)).stat().st_ino for k in POLICY}


def test_an_open_door_is_not_taken_for_the_token_file(rig, capsys, tmp_path, monkeypatch):
    mod, fake, cfg = rig
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(tmp_path / "run"))
    window = tmp_path / "run" / "rediacc" / "bao-door-production.json"
    window.parent.mkdir(parents=True, mode=0o700)
    doc = {"token": _tok("w"), "accessor": "a", "addr": "http://127.0.0.1:9", "end": 4e9}
    window.write_text(json.dumps(doc))
    window.chmod(0o600)
    assert bao_env.read_token("release") == _tok("w")
    assert mod.main(["--kind", "release"]) == 0
    assert capsys.readouterr().out.splitlines() == ["release renewed"]
    assert [c[2] for c in fake.calls] == [_tok("r")]
    assert _file(cfg, "release") == _tok("r")


def test_nothing_the_script_prints_holds_a_token(rig, capsys):
    mod, fake, _cfg = rig
    del fake.live[_tok("r")]
    mod.main([])
    mod.main(["--remint"])
    seen = capsys.readouterr()
    text = seen.out + seen.err
    assert "hvs." not in text
    for tok in [*fake.live, _tok("r"), _tok("a"), _tok("p")]:
        assert tok not in text
        assert tok[4:] not in text


def test_an_expired_token_is_reminted_with_the_admin_token_and_written_atomically_at_0600(
    rig, capsys
):
    mod, fake, cfg = rig
    del fake.live[_tok("r")]
    before = os.umask(0)
    try:
        assert mod.main(["--kind", "release"]) == 0
    finally:
        os.umask(before)
    assert capsys.readouterr().out == "release re-minted\n"
    new = _file(cfg, "release")
    assert new != _tok("r")
    assert fake.live[new]["policies"] == ["local-release"]
    assert stat.S_IMODE((cfg / "bao-release-token").stat().st_mode) == 0o600
    assert not list(cfg.glob("*.tmp"))
    mint = [c for c in fake.calls if c[1] == "auth/token/create-orphan"]
    assert [c[2] for c in mint] == [_tok("a")]


def test_remint_replaces_every_token_and_revokes_the_old_ones(rig, capsys):
    mod, fake, cfg = rig
    old = {k: _file(cfg, k) for k in POLICY}
    assert mod.main(["--remint"]) == 0
    assert capsys.readouterr().out.splitlines() == [
        "release re-minted",
        "pr re-minted",
        "admin re-minted",
    ]
    for kind, token in old.items():
        assert token not in fake.live
        assert _file(cfg, kind) in fake.live
        assert _file(cfg, kind) != token
    assert fake.live[_file(cfg, "pr")]["policies"] == ["pr-safe"]
    assert [c[1] for c in fake.calls].count("auth/token/revoke-self") == 3


def test_a_dead_admin_token_refuses_naming_the_file_and_changes_nothing(rig, capsys):
    mod, fake, cfg = rig
    del fake.live[_tok("a")]
    del fake.live[_tok("p")]
    before = {k: _file(cfg, k) for k in POLICY}
    assert mod.main(["--kind", "pr"]) == 1
    out = capsys.readouterr().out
    assert out.startswith("pr REFUSED:")
    assert before == {k: _file(cfg, k) for k in POLICY}
    assert not list(cfg.glob("*.tmp"))


def test_a_mint_the_lookup_does_not_prove_is_never_written(rig, capsys):
    mod, fake, cfg = rig
    del fake.live[_tok("r")]
    fake.lookup_policies = ["default"]
    assert mod.main(["--kind", "release"]) == 1
    assert (
        "release REFUSED: the new token lacks the local-release policy" in capsys.readouterr().out
    )
    assert _file(cfg, "release") == _tok("r")
    fake.lookup_policies = None
    fake.lookup_period = 3600
    assert mod.main(["--kind", "release"]) == 1
    assert "not periodic at 768h" in capsys.readouterr().out
    assert _file(cfg, "release") == _tok("r")


def test_a_remint_carries_the_policy_the_map_names_for_each_kind(rig, capsys):
    mod, fake, cfg = rig
    assert mod.main(["--remint"]) == 0
    capsys.readouterr()
    carried = {kind: fake.live[_file(cfg, kind)]["policies"] for kind in POLICY}
    assert carried == {
        "release": ["local-release"],
        "admin": ["local-admin"],
        "pr": ["pr-safe"],
    }


def test_a_kind_the_map_names_no_policy_for_is_refused_and_nothing_is_minted(rig, capsys):
    mod, fake, cfg = rig
    root = Path(os.environ["BAO_ENV_ROOT"])
    mp = root / ".ci" / "config" / "bao-secret-map.json"
    doc = json.loads(mp.read_text())
    del doc["local_tokens"]["release"]
    mp.write_text(json.dumps(doc))
    assert mod.main(["--remint", "--kind", "release"]) == 1
    assert "release REFUSED:" in capsys.readouterr().out
    assert fake.minted == 0
    assert _file(cfg, "release") == _tok("r")


def _set_local_tokens(value) -> None:
    mp = Path(os.environ["BAO_ENV_ROOT"]) / ".ci" / "config" / "bao-secret-map.json"
    doc = json.loads(mp.read_text())
    doc["local_tokens"] = value
    mp.write_text(json.dumps(doc))


@pytest.mark.parametrize(
    ("kind", "policy"),
    [
        ("release", "root"),
        ("admin", "root"),
        ("release", "default"),
        ("release", "admin"),
        ("release", "local-admin"),
        ("pr", "local-release"),
        ("admin", "something-new"),
    ],
)
def test_a_map_policy_outside_the_kinds_allowlist_is_refused_and_nothing_is_minted(
    rig, capsys, kind, policy
):
    mod, fake, cfg = rig
    _set_local_tokens({**LOCAL_TOKENS, kind: {"file": "bao-%s-token" % kind, "policy": policy}})
    before = _file(cfg, kind)
    assert mod.main(["--remint", "--kind", kind]) == 1
    out = capsys.readouterr().out
    assert out.startswith("%s REFUSED:" % kind)
    assert policy in out
    assert fake.minted == 0
    assert _file(cfg, kind) == before


@pytest.mark.parametrize("value", [["release"], "local-release", 7])
def test_a_non_object_local_tokens_is_a_per_kind_refusal_not_a_traceback(rig, capsys, value):
    mod, fake, _cfg = rig
    _set_local_tokens(value)
    assert mod.main(["--remint", "--kind", "release"]) == 1
    assert capsys.readouterr().out.startswith("release REFUSED:")
    assert fake.minted == 0


def test_dry_run_contacts_nothing_and_writes_nothing(rig, capsys):
    mod, fake, _cfg = rig
    assert mod.main(["--dry-run"]) == 0
    assert capsys.readouterr().out.splitlines() == [
        "release would renew",
        "pr would renew",
        "admin would renew",
    ]
    assert fake.calls == []
    assert mod.main(["--dry-run", "--remint", "--kind", "pr"]) == 0
    assert capsys.readouterr().out == "pr would re-mint\n"
    assert fake.calls == []


def test_argv_never_carries_a_token_or_a_token_flag(rig, capsys):
    mod, fake, _cfg = rig
    assert mod.main(["--token", "x"]) == 2
    assert mod.main([_tok("z")]) == 2
    assert mod.main(["--value=anything"]) == 2
    err = capsys.readouterr().err
    assert err.count("refused:") == 3
    assert _tok("z") not in err
    assert fake.calls == []


def test_a_group_readable_token_file_is_refused_not_renewed(rig, capsys):
    mod, fake, cfg = rig
    (cfg / "bao-pr-token").chmod(0o640)
    assert mod.main(["--kind", "pr"]) == 1
    assert capsys.readouterr().out.startswith("pr REFUSED:")
    assert fake.calls == []


def test_a_bad_period_is_a_usage_error(rig):
    mod, fake, _cfg = rig
    assert mod.main(["--period", "30m"]) == 2
    assert fake.calls == []


def test_write_token_atomic_leaves_the_old_file_when_the_write_fails(rig, monkeypatch):
    mod, _fake, cfg = rig
    path = str(cfg / "bao-pr-token")
    monkeypatch.setattr(os, "replace", lambda *_a: (_ for _ in ()).throw(OSError("boom")))
    with pytest.raises(OSError, match="boom"):
        mod.write_token_atomic(path, _tok("q"))
    assert _file(cfg, "pr") == _tok("p")
    assert not list(cfg.glob("*.tmp"))
