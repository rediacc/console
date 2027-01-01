"""Every enterprise store reader, writer and deleter reaches OpenBao with the `admin` token only.

The company secrets live under `enterprise/<id>/<KEY>`, and the release token (`bao-release-token`) never reaches them: `secrets.bao_session` reads `bao-admin-token` and nothing else. The `enterprise` and `enterprise-mint` profiles name the admin token file too, so their hydrate fetches with it. No request leaves the process: `read_value` and the client's `request` are faked and record the token they were handed.
"""

import json
import pathlib
from typing import Any, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bao_env, bws_env
from rediacc_ci.enterprise import cli, lifecycle_adapters, secrets

RELEASE = "hvs.fixture-release-token-not-a-credential"
ADMIN = "hvs.fixture-admin-token-not-a-credential"
CID = "c0123456789abcdef"


@pytest.fixture
def seen(tmp_path, monkeypatch):
    xdg = tmp_path / "xdg"
    (xdg / "rediacc").mkdir(parents=True)
    (xdg / "rediacc").chmod(0o700)
    for name, token in (("bao-admin-token", ADMIN), ("bao-release-token", RELEASE)):
        f = xdg / "rediacc" / name
        f.write_text(token + "\n", encoding="utf-8")
        f.chmod(0o600)
    monkeypatch.setenv("XDG_CONFIG_HOME", str(xdg))
    got: list[str] = []

    def read_value(_doc, token, _path):
        got.append(token)

    monkeypatch.setattr(bao_env, "read_value", read_value)
    return got, xdg


def test_the_company_store_reads_with_the_admin_token(seen) -> None:
    got, _xdg = seen
    secrets.BaoStore.from_env("enterprise").read([CID + "_X"])
    assert got == [ADMIN]


def test_the_lifecycle_deleter_checks_with_the_admin_token(seen) -> None:
    got, _xdg = seen
    deleter = lifecycle_adapters.BaoDeleter.from_env("enterprise")
    assert deleter.delete(CID + "_ACCOUNT_JWT_SECRET") is False
    assert got == [ADMIN]


def test_the_cli_store_pair_checks_with_the_admin_token(seen) -> None:
    got, _xdg = seen
    exists, _delete = cli._live_bao(RuntimeError)
    exists("enterprise/%s/X" % CID)
    assert got == [ADMIN]


def test_the_delete_request_carries_the_admin_token_and_the_metadata_path(
    seen, monkeypatch
) -> None:
    _got, _xdg = seen
    calls: list[tuple] = []
    bc = bao_env.client()
    monkeypatch.setattr(
        bc,
        "request",
        lambda method, url, **kw: cast("Any", calls).append((method, url, kw.get("token"))) or {},
    )
    _exists, delete = cli._live_bao(RuntimeError)
    assert delete("enterprise/%s/X" % CID) == 0
    assert len(calls) == 1
    method, url, token = calls[0]
    assert (method, token) == ("DELETE", ADMIN)
    assert url.endswith("/v1/enterprise/metadata/%s/X" % CID)


def test_without_the_admin_file_the_store_refuses_and_never_uses_the_release_token(seen) -> None:
    got, xdg = seen
    (xdg / "rediacc" / "bao-admin-token").unlink()
    with pytest.raises(secrets.SecretsError, match="bao-admin-token"):
        secrets.BaoStore.from_env("enterprise")
    with pytest.raises(lifecycle_adapters.LifecycleError, match="bao-admin-token"):
        lifecycle_adapters.BaoDeleter.from_env("enterprise")
    with pytest.raises(RuntimeError, match="bao-admin-token"):
        cli._live_bao(RuntimeError)
    assert got == []


def test_the_enterprise_profiles_fetch_with_the_admin_token_file() -> None:
    supply = json.loads(
        (pathlib.Path(paths.repo_root()) / ".ci" / "config" / "secret-supply.json").read_text(
            encoding="utf-8"
        )
    )
    consumers = supply["consumers"]
    for name in ("enterprise", "enterprise-mint", "rotation"):
        assert consumers[name].get("token_file") == bws_env.ADMIN_FILE_NAME, name
